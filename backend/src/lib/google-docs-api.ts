import { z } from 'zod';
import {
  GoogleDriveAccessError,
  GoogleDriveApiError,
  GoogleDriveNotFoundError,
} from './google-drive-api.js';
import { GoogleWorkspaceReconnectError } from './google-oauth.js';

const DOCS_API_BASE = 'https://docs.googleapis.com/v1/documents';
const TIMEOUT_MS = 30_000;

export class GoogleDocRevisionConflictError extends Error {
  public constructor() {
    super('Dokumen Google Docs telah berubah sejak draf dibuat. Muat ulang dan buat draf baru.');
    this.name = 'GoogleDocRevisionConflictError';
  }
}

const textRunSchema = z.object({
  content: z.string().optional(),
});

const paragraphElementSchema = z.object({
  textRun: textRunSchema.optional(),
});

const paragraphSchema = z.object({
  paragraphStyle: z
    .object({
      namedStyleType: z.string().optional(),
    })
    .optional(),
  elements: z.array(paragraphElementSchema).default([]),
});

interface TableCellLike {
  content?: readonly StructuralElementLike[] | undefined;
}

interface TableRowLike {
  tableCells?: readonly TableCellLike[] | undefined;
}

interface StructuralElementLike {
  paragraph?: z.infer<typeof paragraphSchema> | undefined;
  table?: { tableRows?: readonly TableRowLike[] | undefined } | undefined;
}

const rawDocumentSchema = z.object({
  documentId: z.string().min(1),
  title: z.string(),
  revisionId: z.string().optional(),
  body: z
    .object({
      content: z.array(z.record(z.string(), z.unknown())).default([]),
    })
    .optional(),
});

export interface GoogleDocumentData {
  readonly documentId: string;
  readonly title: string;
  readonly revisionId: string | null;
  readonly text: string;
}

export type GoogleDocEditRequest =
  | {
      readonly insertText: {
        readonly endOfSegmentLocation: Record<string, never>;
        readonly text: string;
      };
    }
  | {
      readonly replaceAllText: {
        readonly containsText: {
          readonly text: string;
          readonly matchCase: boolean;
        };
        readonly replaceText: string;
      };
    };

function assertDocsResponseOk(response: Response, context: string): void {
  if (response.status === 401) {
    throw new GoogleWorkspaceReconnectError();
  }
  if (response.status === 403) {
    throw new GoogleDriveAccessError('Akses ke Google Docs dicabut atau tidak diizinkan.');
  }
  if (response.status === 404) {
    throw new GoogleDriveNotFoundError('Google Docs tidak ditemukan.');
  }
  if (!response.ok) {
    throw new GoogleDriveApiError(
      response.status,
      `Google Docs ${context} failed with status ${response.status}.`,
    );
  }
}

function headingPrefix(namedStyleType: string | undefined): string {
  switch (namedStyleType) {
    case 'HEADING_1':
      return '# ';
    case 'HEADING_2':
      return '## ';
    case 'HEADING_3':
      return '### ';
    default:
      return '';
  }
}

function extractParagraphText(paragraph: z.infer<typeof paragraphSchema>): string {
  const raw = paragraph.elements
    .map((el) => el.textRun?.content ?? '')
    .join('')
    .replace(/\n$/, '');
  if (raw.trim() === '') {
    return '';
  }
  return `${headingPrefix(paragraph.paragraphStyle?.namedStyleType)}${raw}`;
}

export function extractGoogleDocText(elements: readonly StructuralElementLike[]): string {
  const lines: string[] = [];
  for (const element of elements) {
    if (element.paragraph !== undefined) {
      const parsed = paragraphSchema.safeParse(element.paragraph);
      if (parsed.success) {
        const line = extractParagraphText(parsed.data);
        if (line !== '') {
          lines.push(line);
        }
      }
      continue;
    }

    if (element.table?.tableRows !== undefined) {
      for (const row of element.table.tableRows) {
        const cells = (row.tableCells ?? []).map((cell) =>
          extractGoogleDocText(cell.content ?? []).replace(/\s+/g, ' ').trim(),
        );
        if (cells.some((cell) => cell !== '')) {
          lines.push(`| ${cells.join(' | ')} |`);
        }
      }
    }
  }
  return lines.join('\n\n');
}

export async function getDocument(
  accessToken: string,
  documentId: string,
): Promise<GoogleDocumentData> {
  const url = `${DOCS_API_BASE}/${encodeURIComponent(documentId)}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertDocsResponseOk(response, 'get');
  const parsed = rawDocumentSchema.parse(await response.json());
  const content = (parsed.body?.content ?? []) as readonly StructuralElementLike[];
  return {
    documentId: parsed.documentId,
    title: parsed.title,
    revisionId: parsed.revisionId ?? null,
    text: extractGoogleDocText(content),
  };
}

export async function createDocument(
  accessToken: string,
  title: string,
  initialText?: string,
): Promise<GoogleDocumentData> {
  const response = await fetch(DOCS_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: title.trim() }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertDocsResponseOk(response, 'create');
  const parsed = rawDocumentSchema.parse(await response.json());

  const content = initialText ?? '';
  if (content.trim() !== '') {
    await batchUpdateDocument(
      accessToken,
      parsed.documentId,
      [{ insertText: { endOfSegmentLocation: {}, text: content } }],
      parsed.revisionId,
    );
  }

  return {
    documentId: parsed.documentId,
    title: parsed.title,
    revisionId: parsed.revisionId ?? null,
    text: content,
  };
}

export async function batchUpdateDocument(
  accessToken: string,
  documentId: string,
  requests: readonly GoogleDocEditRequest[],
  requiredRevisionId?: string | null,
): Promise<void> {
  const body: Record<string, unknown> = { requests };
  if (requiredRevisionId !== undefined && requiredRevisionId !== null && requiredRevisionId !== '') {
    body.writeControl = { requiredRevisionId };
  }
  const response = await fetch(`${DOCS_API_BASE}/${encodeURIComponent(documentId)}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (response.status === 400 || response.status === 409 || response.status === 412) {
    const rawText = await response.text().catch(() => '');
    if (
      requiredRevisionId !== undefined &&
      requiredRevisionId !== null &&
      /revision|writeControl|precondition/i.test(rawText)
    ) {
      throw new GoogleDocRevisionConflictError();
    }
    throw new GoogleDriveApiError(
      response.status,
      `Google Docs batchUpdate failed with status ${response.status}.`,
    );
  }

  assertDocsResponseOk(response, 'batchUpdate');
}
