import type { Context } from 'hono';
import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import {
  DEFAULT_BUG_REPORTS_LIMIT,
  MAX_BUG_DESCRIPTION_CHARS,
  MAX_BUG_REPORT_PAGE_URL_CHARS,
  MAX_BUG_REPORT_SCREENSHOT_BYTES,
  MAX_BUG_REPORT_USER_AGENT_CHARS,
  MAX_BUG_REPORTS_LIMIT,
  MAX_BUG_TITLE_CHARS,
  MIN_BUG_DESCRIPTION_CHARS,
  MIN_BUG_TITLE_CHARS,
  bugReportCategorySchema,
  bugReportScreenshotMimeSchema,
  type BugReportScreenshotMime,
  type BugReportScreenshotUploadDto,
  type CreateBugReportInputDto,
  type ListBugReportsQueryDto,
} from './bug-reports.dto.js';
import { stripControlAndBidiChars } from '../skills/skills.request.js';

const bugReportIdSchema = z.uuid('ID laporan bug tidak valid.');

const RAW_SCREENSHOT_EXTENSION_BY_MIME: Record<BugReportScreenshotMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const optionalContextSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, false).trim())
  .transform((value) => (value === '' ? null : value))
  .nullable();

const pageUrlSchema = optionalContextSchema.pipe(
  z
    .string()
    .max(MAX_BUG_REPORT_PAGE_URL_CHARS, 'URL halaman maksimal 500 karakter.')
    .refine(
      (value) =>
        value.startsWith('http://') ||
        value.startsWith('https://') ||
        (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')),
      'URL atau path halaman tidak valid.',
    )
    .nullable(),
);

const userAgentSchema = optionalContextSchema.pipe(
  z.string().max(MAX_BUG_REPORT_USER_AGENT_CHARS, 'User agent maksimal 300 karakter.').nullable(),
);

const requestIdSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, false).trim())
  .pipe(
    z
      .string()
      .min(1, 'ID permintaan tidak boleh kosong.')
      .max(128, 'ID permintaan maksimal 128 karakter.'),
  );

export function sanitizeRequestIdHeader(raw: string | undefined): string | null {
  if (raw === undefined) {
    return null;
  }
  const parsed = requestIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const sanitizedTitleSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, false).trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(MIN_BUG_TITLE_CHARS, `Judul bug minimal ${MIN_BUG_TITLE_CHARS} karakter.`)
      .max(MAX_BUG_TITLE_CHARS, `Judul bug maksimal ${MAX_BUG_TITLE_CHARS} karakter.`),
  );

const sanitizedDescriptionSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, true).trim())
  .pipe(
    z
      .string()
      .min(
        MIN_BUG_DESCRIPTION_CHARS,
        `Deskripsi bug minimal ${MIN_BUG_DESCRIPTION_CHARS} karakter.`,
      )
      .max(
        MAX_BUG_DESCRIPTION_CHARS,
        `Deskripsi bug maksimal ${MAX_BUG_DESCRIPTION_CHARS} karakter.`,
      ),
  );

const createBugReportBodySchema = z
  .object({
    title: sanitizedTitleSchema,
    description: sanitizedDescriptionSchema,
    category: bugReportCategorySchema.default('other'),
    page_url: pageUrlSchema.optional(),
    user_agent: userAgentSchema.optional(),
    request_id: requestIdSchema.optional(),
  })
  .strict();

const listBugReportsQuerySchema = z.object({
  limit: z.coerce
    .number('Parameter "limit" harus berupa angka.')
    .int('Parameter "limit" harus berupa bilangan bulat.')
    .min(1, 'Parameter "limit" minimal 1.')
    .max(MAX_BUG_REPORTS_LIMIT, `Parameter "limit" maksimal ${MAX_BUG_REPORTS_LIMIT}.`)
    .default(DEFAULT_BUG_REPORTS_LIMIT),
});

function formatValidationMessage(error: z.ZodError): string {
  const firstIssue = error.issues[0];
  return firstIssue !== undefined ? firstIssue.message : 'Validasi gagal.';
}

async function readJsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppException(400, 'Body permintaan harus berupa JSON valid.');
  }
}

function hasImageSignature(mimeType: BugReportScreenshotMime, bytes: Uint8Array): boolean {
  if (mimeType === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  return (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

function normalizeScreenshotFileName(rawName: string, mimeType: BugReportScreenshotMime): string {
  const sanitized = stripControlAndBidiChars(rawName, false)
    .replace(/[\\/]/g, '_')
    .trim()
    .slice(0, 120);
  if (sanitized === '') {
    return `lampiran.${RAW_SCREENSHOT_EXTENSION_BY_MIME[mimeType]}`;
  }
  return sanitized;
}

function parseScreenshotFile(rawFile: File): Promise<BugReportScreenshotUploadDto> {
  if (rawFile.size === 0) {
    throw new AppException(400, 'Berkas lampiran kosong tidak bisa diunggah.');
  }
  if (rawFile.size > MAX_BUG_REPORT_SCREENSHOT_BYTES) {
    throw new AppException(413, 'Ukuran lampiran screenshot maksimal 5 MB.');
  }
  const parsedMime = bugReportScreenshotMimeSchema.safeParse(rawFile.type.toLowerCase());
  if (!parsedMime.success) {
    throw new AppException(
      400,
      'Format lampiran tidak didukung. Gunakan gambar PNG, JPG, atau WebP.',
    );
  }
  return rawFile.arrayBuffer().then((buffer) => {
    const bytes = new Uint8Array(buffer);
    if (!hasImageSignature(parsedMime.data, bytes)) {
      throw new AppException(
        400,
        'Isi berkas tidak sesuai dengan formatnya. Pastikan berkas tidak rusak.',
      );
    }
    return {
      file_name: normalizeScreenshotFileName(rawFile.name, parsedMime.data),
      mime_type: parsedMime.data,
      file_size: rawFile.size,
      bytes,
    };
  });
}

export function parseListBugReportsQuery(c: Context): ListBugReportsQueryDto {
  const rawLimit = c.req.query('limit');
  const parsed = listBugReportsQuerySchema.safeParse({
    limit: rawLimit === undefined || rawLimit.trim() === '' ? undefined : rawLimit,
  });
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  return parsed.data;
}

export async function parseCreateBugReportRequest(
  c: Context,
  fallbackRequestId: string,
): Promise<CreateBugReportInputDto> {
  const contentType = c.req.header('Content-Type')?.toLowerCase() ?? '';
  if (contentType.startsWith('multipart/form-data')) {
    let body: Record<string, string | File>;
    try {
      body = await c.req.parseBody();
    } catch {
      throw new AppException(400, 'Body permintaan harus berupa multipart/form-data yang valid.');
    }
    const { screenshot: rawScreenshot, ...fields } = body;
    const parsed = createBugReportBodySchema.safeParse(fields);
    if (!parsed.success) {
      throw new AppException(400, formatValidationMessage(parsed.error));
    }
    const screenshot =
      rawScreenshot === undefined || rawScreenshot === ''
        ? null
        : rawScreenshot instanceof File
          ? await parseScreenshotFile(rawScreenshot)
          : (() => {
              throw new AppException(400, 'Lampiran harus berupa berkas gambar.');
            })();
    return {
      title: parsed.data.title,
      description: parsed.data.description,
      category: parsed.data.category,
      page_url: parsed.data.page_url ?? null,
      user_agent: parsed.data.user_agent ?? null,
      request_id:
        parsed.data.request_id ?? sanitizeRequestIdHeader(fallbackRequestId) ?? crypto.randomUUID(),
      screenshot,
    };
  }

  const body = await readJsonBody(c);
  const parsed = createBugReportBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  return {
    title: parsed.data.title,
    description: parsed.data.description,
    category: parsed.data.category,
    page_url: parsed.data.page_url ?? null,
    user_agent: parsed.data.user_agent ?? null,
    request_id:
      parsed.data.request_id ?? sanitizeRequestIdHeader(fallbackRequestId) ?? crypto.randomUUID(),
  };
}

export function parseBugReportIdParam(c: Context): string {
  const parsed = bugReportIdSchema.safeParse(c.req.param('id'));
  if (!parsed.success) {
    throw new AppException(400, 'ID laporan bug tidak valid.');
  }
  return parsed.data;
}
