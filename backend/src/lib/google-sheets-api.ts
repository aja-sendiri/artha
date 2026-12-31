import { z } from 'zod';
import {
  GoogleDriveAccessError,
  GoogleDriveApiError,
  GoogleDriveNotFoundError,
} from './google-drive-api.js';
import { GoogleWorkspaceReconnectError } from './google-oauth.js';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const TIMEOUT_MS = 30_000;
const CELL_RANGE_PATTERN =
  /^(?:(?:'(?:[^']|'')+'|[A-Za-z0-9_ -]+)!)?[A-Za-z]{1,3}\d*(?::[A-Za-z]{1,3}\d*)?$/;

export type SheetCellValue = string | number | boolean | null;

const spreadsheetMetaSchema = z.object({
  spreadsheetId: z.string().min(1),
  spreadsheetUrl: z.string().optional(),
  properties: z.object({ title: z.string() }),
  sheets: z
    .array(
      z.object({
        properties: z.object({
          sheetId: z.number(),
          title: z.string(),
          gridProperties: z
            .object({
              rowCount: z.number().optional(),
              columnCount: z.number().optional(),
            })
            .optional(),
        }),
      }),
    )
    .default([]),
});

const valuesResponseSchema = z.object({
  range: z.string().optional(),
  values: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).default([]),
});

const appendResponseSchema = z.object({
  spreadsheetId: z.string().optional(),
  updates: z
    .object({
      updatedRange: z.string().optional(),
      updatedRows: z.number().optional(),
      updatedColumns: z.number().optional(),
      updatedCells: z.number().optional(),
    })
    .optional(),
});

const updateResponseSchema = z.object({
  spreadsheetId: z.string().optional(),
  updatedRange: z.string().optional(),
  updatedRows: z.number().optional(),
  updatedColumns: z.number().optional(),
  updatedCells: z.number().optional(),
});

export interface SpreadsheetMeta {
  readonly spreadsheetId: string;
  readonly spreadsheetUrl: string | null;
  readonly title: string;
  readonly sheets: readonly {
    readonly sheetId: number;
    readonly title: string;
    readonly rowCount: number | null;
    readonly columnCount: number | null;
  }[];
}

export interface SheetValuesResult {
  readonly range: string;
  readonly values: readonly (readonly SheetCellValue[])[];
}

export interface SheetWriteResult {
  readonly spreadsheetId: string;
  readonly updatedRange: string | null;
  readonly updatedRows: number;
  readonly updatedCells: number;
}

export function isValidSheetRange(range: string): boolean {
  const trimmed = range.trim();
  return trimmed !== '' && trimmed.length <= 150 && CELL_RANGE_PATTERN.test(trimmed);
}

function assertRange(range: string): string {
  const trimmed = range.trim();
  if (!isValidSheetRange(trimmed)) {
    throw new GoogleDriveApiError(400, `Format range Google Sheets tidak valid: "${trimmed}".`);
  }
  return trimmed;
}

function assertSheetsResponseOk(response: Response, context: string): void {
  if (response.status === 401) {
    throw new GoogleWorkspaceReconnectError();
  }
  if (response.status === 403) {
    throw new GoogleDriveAccessError('Akses ke Google Sheets dicabut atau tidak diizinkan.');
  }
  if (response.status === 404) {
    throw new GoogleDriveNotFoundError('Google Sheets tidak ditemukan.');
  }
  if (!response.ok) {
    throw new GoogleDriveApiError(
      response.status,
      `Google Sheets ${context} failed with status ${response.status}.`,
    );
  }
}

export async function getSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string,
): Promise<SpreadsheetMeta> {
  const url = new URL(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}`);
  url.searchParams.set(
    'fields',
    'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))',
  );
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertSheetsResponseOk(response, 'metadata');
  const parsed = spreadsheetMetaSchema.parse(await response.json());
  return {
    spreadsheetId: parsed.spreadsheetId,
    spreadsheetUrl: parsed.spreadsheetUrl ?? null,
    title: parsed.properties.title,
    sheets: parsed.sheets.map((sheet) => ({
      sheetId: sheet.properties.sheetId,
      title: sheet.properties.title,
      rowCount: sheet.properties.gridProperties?.rowCount ?? null,
      columnCount: sheet.properties.gridProperties?.columnCount ?? null,
    })),
  };
}

export async function getSheetValues(
  accessToken: string,
  spreadsheetId: string,
  range: string,
): Promise<SheetValuesResult> {
  const safeRange = assertRange(range);
  const url = new URL(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeRange)}`,
  );
  url.searchParams.set('valueRenderOption', 'FORMATTED_VALUE');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertSheetsResponseOk(response, 'values.get');
  const parsed = valuesResponseSchema.parse(await response.json());
  return {
    range: parsed.range ?? safeRange,
    values: parsed.values,
  };
}

export async function createSpreadsheet(
  accessToken: string,
  title: string,
  sheetTitle?: string,
  initialRows?: readonly (readonly SheetCellValue[])[],
): Promise<SpreadsheetMeta> {
  const resolvedSheetTitle = sheetTitle?.trim() || 'Sheet1';
  const createResponse = await fetch(SHEETS_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: title.trim() },
      sheets: [{ properties: { title: resolvedSheetTitle } }],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertSheetsResponseOk(createResponse, 'create');
  const parsed = spreadsheetMetaSchema.parse(await createResponse.json());
  const meta: SpreadsheetMeta = {
    spreadsheetId: parsed.spreadsheetId,
    spreadsheetUrl: parsed.spreadsheetUrl ?? null,
    title: parsed.properties.title,
    sheets: parsed.sheets.map((sheet) => ({
      sheetId: sheet.properties.sheetId,
      title: sheet.properties.title,
      rowCount: sheet.properties.gridProperties?.rowCount ?? null,
      columnCount: sheet.properties.gridProperties?.columnCount ?? null,
    })),
  };

  if (initialRows !== undefined && initialRows.length > 0) {
    const escapedSheet = resolvedSheetTitle.replace(/'/g, "''");
    await updateSheetRange(
      accessToken,
      meta.spreadsheetId,
      `'${escapedSheet}'!A1`,
      initialRows,
    );
  }

  return meta;
}

export async function appendSheetRows(
  accessToken: string,
  spreadsheetId: string,
  range: string,
  rows: readonly (readonly SheetCellValue[])[],
): Promise<SheetWriteResult> {
  const safeRange = assertRange(range);
  const url = new URL(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeRange)}:append`,
  );
  url.searchParams.set('valueInputOption', 'RAW');
  url.searchParams.set('insertDataOption', 'INSERT_ROWS');
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ values: rows }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertSheetsResponseOk(response, 'values.append');
  const parsed = appendResponseSchema.parse(await response.json());
  return {
    spreadsheetId: parsed.spreadsheetId ?? spreadsheetId,
    updatedRange: parsed.updates?.updatedRange ?? null,
    updatedRows: parsed.updates?.updatedRows ?? 0,
    updatedCells: parsed.updates?.updatedCells ?? 0,
  };
}

export async function updateSheetRange(
  accessToken: string,
  spreadsheetId: string,
  range: string,
  values: readonly (readonly SheetCellValue[])[],
): Promise<SheetWriteResult> {
  const safeRange = assertRange(range);
  const url = new URL(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeRange)}`,
  );
  url.searchParams.set('valueInputOption', 'RAW');
  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ range: safeRange, values }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  assertSheetsResponseOk(response, 'values.update');
  const parsed = updateResponseSchema.parse(await response.json());
  return {
    spreadsheetId: parsed.spreadsheetId ?? spreadsheetId,
    updatedRange: parsed.updatedRange ?? null,
    updatedRows: parsed.updatedRows ?? 0,
    updatedCells: parsed.updatedCells ?? 0,
  };
}
