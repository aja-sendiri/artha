import type { Context } from 'hono';
import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import {
  DEFAULT_BUG_REPORTS_LIMIT,
  MAX_BUG_DESCRIPTION_CHARS,
  MAX_BUG_REPORT_PAGE_URL_CHARS,
  MAX_BUG_REPORT_USER_AGENT_CHARS,
  MAX_BUG_REPORTS_LIMIT,
  MAX_BUG_TITLE_CHARS,
  MIN_BUG_DESCRIPTION_CHARS,
  MIN_BUG_TITLE_CHARS,
  bugReportCategorySchema,
  type CreateBugReportInputDto,
  type ListBugReportsQueryDto,
} from './bug-reports.dto.js';
import { stripControlAndBidiChars } from '../skills/skills.request.js';

const bugReportIdSchema = z.uuid('ID laporan bug tidak valid.');

const optionalContextSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, false).trim())
  .transform((value) => (value === '' ? null : value))
  .nullable();

const pageUrlSchema = optionalContextSchema.pipe(
  z
    .string()
    .max(MAX_BUG_REPORT_PAGE_URL_CHARS, 'URL halaman maksimal 500 karakter.')
    .refine((value) => value.startsWith('http://') || value.startsWith('https://'), 'URL halaman tidak valid.')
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
