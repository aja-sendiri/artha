import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { extractText, getDocumentProxy } from 'unpdf';
import { AppException } from '../../exceptions/app-exception.js';
import type { ContextAiStatus, ContextSourceType } from './contexts.dto.js';

export interface ParseContextInput {
  readonly sourceType: ContextSourceType;
  readonly fileName: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

export interface ParseContextResult {
  readonly aiStatus: ContextAiStatus;
  readonly extractedJson: Record<string, unknown> | null;
  readonly confidence: number | null;
  readonly errorMessage: string | null;
}

const MAX_SAMPLE_ROWS = 20;
const MAX_TEXT_PREVIEW = 4000;
const MAX_ZIP_LISTED_ENTRIES = 100;
const MAX_ZIP_ENTRIES = 1000;
const MAX_ZIP_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
const MAX_PDF_PAGES = 200;

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const GIF_SIGNATURE = [0x47, 0x49, 0x46, 0x38];
const BMP_SIGNATURE = [0x42, 0x4d];
const RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46];
const WEBP_SIGNATURE = [0x57, 0x45, 0x42, 0x50];

function isRasterImage(bytes: Uint8Array): boolean {
  return (
    startsWith(bytes, PNG_SIGNATURE) ||
    startsWith(bytes, JPEG_SIGNATURE) ||
    startsWith(bytes, GIF_SIGNATURE) ||
    startsWith(bytes, BMP_SIGNATURE) ||
    (startsWith(bytes, RIFF_SIGNATURE) && startsWith(bytes, WEBP_SIGNATURE, 8))
  );
}

export function assertFileSignature(
  sourceType: ContextSourceType,
  fileName: string,
  bytes: Uint8Array,
): void {
  const isCsv = fileName.toLowerCase().endsWith('.csv');
  let ok = true;

  if (sourceType === 'image') ok = isRasterImage(bytes);
  else if (sourceType === 'pdf') ok = startsWith(bytes, PDF_SIGNATURE);
  else if (sourceType === 'zip' || (sourceType === 'xlsx' && !isCsv)) {
    ok = startsWith(bytes, ZIP_SIGNATURE);
  } else if (sourceType === 'chat_text' || isCsv) {
    ok = !bytes.subarray(0, 8192).includes(0);
  }

  if (!ok) {
    throw new AppException(400, 'Isi berkas tidak sesuai dengan formatnya. Pastikan berkas tidak rusak.');
  }
}

function readUncompressedSize(entry: object): number {
  if (!('_data' in entry)) return 0;
  const data = entry._data;
  if (typeof data !== 'object' || data === null || !('uncompressedSize' in data)) return 0;
  return typeof data.uncompressedSize === 'number' ? data.uncompressedSize : 0;
}

async function measureEntryBytes(entry: JSZip.JSZipObject, remaining: number): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    let entryBytes = 0;
    let settled = false;
    const stream = entry.nodeStream('nodebuffer');
    const cleanup = () => {
      if ('destroy' in stream && typeof stream.destroy === 'function') {
        stream.destroy();
      }
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    stream.on('data', (chunk: Buffer | Uint8Array) => {
      entryBytes += chunk.byteLength;
      if (entryBytes > remaining) {
        fail(new Error('Isi arsip terlalu besar setelah diekstrak'));
      }
    });
    stream.on('error', (err: unknown) => {
      fail(err instanceof Error ? err : new Error('Gagal mengekstrak arsip'));
    });
    stream.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(entryBytes);
    });
  });
}

async function loadSafeZip(
  bytes: Uint8Array,
  maxUncompressedBytes: number = MAX_ZIP_UNCOMPRESSED_BYTES,
): Promise<JSZip> {
  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Arsip berisi lebih dari ${MAX_ZIP_ENTRIES} berkas`);
  }

  let totalUncompressed = entries.reduce((sum, entry) => sum + readUncompressedSize(entry), 0);
  if (totalUncompressed > maxUncompressedBytes) {
    throw new Error('Isi arsip terlalu besar setelah diekstrak');
  }

  let actualTotal = 0;
  for (const entry of entries) {
    const remaining = maxUncompressedBytes - actualTotal;
    actualTotal += await measureEntryBytes(entry, remaining);
  }

  return zip;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (char === '"') inQuotes = false;
      else current += char;
    } else if (char === '"') inQuotes = true;
    else if (char === ',') {
      cells.push(current.trim());
      current = '';
    } else current += char;
  }
  cells.push(current.trim());
  return cells;
}

function parseCsvPreview(bytes: Uint8Array): Record<string, unknown> {
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rows = lines.slice(0, MAX_SAMPLE_ROWS + 1).map(splitCsvLine);

  const headers = rows[0] ?? [];
  const sampleRows = rows.slice(1);

  return {
    kind: 'csv',
    total_lines: lines.length,
    headers,
    sample_rows: sampleRows,
  };
}

async function parseSpreadsheet(
  bytes: Uint8Array,
  fileName: string,
): Promise<Record<string, unknown>> {
  if (fileName.toLowerCase().endsWith('.csv')) {
    return parseCsvPreview(bytes);
  }

  await loadSafeZip(bytes);
  const workbook = new ExcelJS.Workbook();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  await workbook.xlsx.load(copy.buffer);

  const sheets = workbook.worksheets.map((sheet) => {
    const sampleRows: unknown[][] = [];
    const limit = Math.min(sheet.rowCount, MAX_SAMPLE_ROWS + 1);

    for (let rowIndex = 1; rowIndex <= limit; rowIndex += 1) {
      const row = sheet.getRow(rowIndex);
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      sampleRows.push(values);
    }

    return {
      name: sheet.name,
      row_count: sheet.rowCount,
      column_count: sheet.columnCount,
      sample_rows: sampleRows,
    };
  });

  return {
    kind: 'xlsx',
    sheet_count: sheets.length,
    sheets,
  };
}

async function parsePdf(bytes: Uint8Array): Promise<Record<string, unknown>> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const pdf = await getDocumentProxy(copy);
  if (pdf.numPages > MAX_PDF_PAGES) {
    throw new Error(`PDF lebih dari ${MAX_PDF_PAGES} halaman`);
  }
  const { totalPages, text } = await extractText(pdf, { mergePages: true });
  const trimmed = text.trim();

  return {
    kind: 'pdf',
    total_pages: totalPages,
    char_count: trimmed.length,
    text_preview: trimmed.slice(0, MAX_TEXT_PREVIEW),
  };
}

async function parseZip(bytes: Uint8Array): Promise<Record<string, unknown>> {
  const zip = await loadSafeZip(bytes);
  const fileEntries = Object.values(zip.files).filter((entry) => !entry.dir);

  return {
    kind: 'zip',
    total_entries: fileEntries.length,
    entries: fileEntries.slice(0, MAX_ZIP_LISTED_ENTRIES).map((entry) => ({
      name: entry.name,
      date: entry.date.toISOString(),
    })),
  };
}

function parseChatText(bytes: Uint8Array): Record<string, unknown> {
  const text = new TextDecoder('utf-8').decode(bytes).trim();
  return {
    kind: 'chat_text',
    char_count: text.length,
    text_preview: text.slice(0, MAX_TEXT_PREVIEW),
  };
}

export async function parseContextLocally(
  input: ParseContextInput,
): Promise<ParseContextResult> {
  if (input.sourceType === 'image') {
    return {
      aiStatus: 'pending',
      extractedJson: {
        kind: 'image',
        mime_type: input.mimeType,
        note: 'Menunggu ekstraksi AI vision / OCR.',
      },
      confidence: null,
      errorMessage: null,
    };
  }

  try {
    let extractedJson: Record<string, unknown>;

    switch (input.sourceType) {
      case 'xlsx':
        extractedJson = await parseSpreadsheet(input.bytes, input.fileName);
        break;
      case 'pdf':
        extractedJson = await parsePdf(input.bytes);
        break;
      case 'zip':
        extractedJson = await parseZip(input.bytes);
        break;
      case 'chat_text':
        extractedJson = parseChatText(input.bytes);
        break;
    }

    return {
      aiStatus: 'completed',
      extractedJson,
      confidence: 100,
      errorMessage: null,
    };
  } catch (error: unknown) {
    const rawMessage = error instanceof Error ? error.message : '';
    const isSafeValidationError =
      rawMessage.startsWith('Arsip berisi lebih dari') ||
      rawMessage.startsWith('Isi arsip terlalu besar') ||
      rawMessage.startsWith('PDF melebihi batas');
    if (!isSafeValidationError && error instanceof Error) {
      console.error(
        JSON.stringify({
          scope: 'contexts_parser',
          sourceType: input.sourceType,
          message: error.message.slice(0, 200),
        }),
      );
    }
    return {
      aiStatus: 'failed',
      extractedJson: null,
      confidence: null,
      errorMessage: isSafeValidationError
        ? rawMessage
        : 'Gagal membaca isi berkas. Pastikan berkas tidak rusak dan sesuai format.',
    };
  }
}
