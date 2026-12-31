import { afterEach, describe, expect, it } from 'bun:test';
import {
  GoogleDocRevisionConflictError,
  batchUpdateDocument,
  extractGoogleDocText,
} from '../../src/lib/google-docs-api.js';
import {
  GoogleDriveAccessError,
  GoogleDriveNotFoundError,
  getDriveFileMetadata,
} from '../../src/lib/google-drive-api.js';
import {
  appendSheetRows,
  isValidSheetRange,
  updateSheetRange,
} from '../../src/lib/google-sheets-api.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('google workspace REST clients', () => {
  it('validates Google Sheets A1 ranges', () => {
    expect(isValidSheetRange('Sheet1!A1:D10')).toBe(true);
    expect(isValidSheetRange("'Stok Harian'!A1:C20")).toBe(true);
    expect(isValidSheetRange("'O''Brien'!A1:B2")).toBe(true);
    expect(isValidSheetRange('a1:c3')).toBe(true);
    expect(isValidSheetRange('A1:B2')).toBe(true);
    expect(isValidSheetRange("'Sheet'A1")).toBe(false);
    expect(isValidSheetRange('')).toBe(false);
    expect(isValidSheetRange('Sheet1!../../evil')).toBe(false);
  });

  it('sends RAW valueInputOption and INSERT_ROWS on appendSheetRows', async () => {
    let capturedUrl = '';
    let capturedBody = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          spreadsheetId: 'sheet-1',
          updates: { updatedRange: 'Sheet1!A2:B2', updatedRows: 1, updatedCells: 2 },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const result = await appendSheetRows('tok', 'sheet-1', 'Sheet1!A:B', [['Kopi', 10]]);
    expect(capturedUrl).toContain('valueInputOption=RAW');
    expect(capturedUrl).toContain('insertDataOption=INSERT_ROWS');
    expect(capturedBody).toBe(JSON.stringify({ values: [['Kopi', 10]] }));
    expect(result.updatedRows).toBe(1);
  });

  it('sends RAW valueInputOption on updateSheetRange', async () => {
    let capturedUrl = '';
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      capturedUrl = String(input);
      return new Response(
        JSON.stringify({ spreadsheetId: 'sheet-1', updatedRows: 1, updatedCells: 1 }),
        { status: 200 },
      );
    }) as typeof fetch;

    await updateSheetRange('tok', 'sheet-1', 'Sheet1!B2:B2', [['=IMPORTXML("x","y")']]);
    expect(capturedUrl).toContain('valueInputOption=RAW');
  });

  it('maps Drive 403 and 404 to typed access/not-found errors', async () => {
    globalThis.fetch = (async () => new Response('', { status: 403 })) as typeof fetch;
    await expect(getDriveFileMetadata('tok', 'f1')).rejects.toBeInstanceOf(GoogleDriveAccessError);

    globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
    await expect(getDriveFileMetadata('tok', 'f1')).rejects.toBeInstanceOf(
      GoogleDriveNotFoundError,
    );
  });

  it('maps Docs revision precondition errors to GoogleDocRevisionConflictError', async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'requiredRevisionId mismatch' } }), {
        status: 400,
      })) as typeof fetch;

    await expect(
      batchUpdateDocument(
        'tok',
        'doc-1',
        [{ insertText: { endOfSegmentLocation: {}, text: 'Halo' } }],
        'rev-old',
      ),
    ).rejects.toBeInstanceOf(GoogleDocRevisionConflictError);
  });

  it('extracts headings and tables from Google Docs JSON', () => {
    const text = extractGoogleDocText([
      {
        paragraph: {
          paragraphStyle: { namedStyleType: 'HEADING_1' },
          elements: [{ textRun: { content: 'Laporan Stok\n' } }],
        },
      },
      {
        paragraph: {
          elements: [{ textRun: { content: 'Semua stok aman.\n' } }],
        },
      },
      {
        table: {
          tableRows: [
            {
              tableCells: [
                { content: [{ paragraph: { elements: [{ textRun: { content: 'Item\n' } }] } }] },
                { content: [{ paragraph: { elements: [{ textRun: { content: 'Qty\n' } }] } }] },
              ],
            },
          ],
        },
      },
    ]);
    expect(text).toContain('# Laporan Stok');
    expect(text).toContain('Semua stok aman.');
    expect(text).toContain('| Item | Qty |');
  });

  it('aborts streaming Drive export above 15 MB without Content-Length', async () => {
    const { exportDriveFile } = await import('../../src/lib/google-drive-api.js');
    let chunksPulled = 0;
    const chunk = new Uint8Array(4 * 1024 * 1024);
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        controller.enqueue(chunk);
        if (chunksPulled >= 10) {
          controller.close();
        }
      },
    });
    globalThis.fetch = (async () => new Response(stream, { status: 200 })) as typeof fetch;

    await expect(
      exportDriveFile('tok', 'file-1', 'text/csv', {
        'text/csv': 'https://docs.google.com/export?id=file-1',
      }),
    ).rejects.toThrow('15 MB');
    expect(chunksPulled).toBeLessThan(10);
  });

  it('maps Docs HTTP 412 to GoogleDocRevisionConflictError', async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'Precondition Failed' } }), {
        status: 412,
      })) as typeof fetch;

    await expect(
      batchUpdateDocument(
        'tok',
        'doc-1',
        [{ insertText: { endOfSegmentLocation: {}, text: 'Halo' } }],
        'rev-old',
      ),
    ).rejects.toBeInstanceOf(GoogleDocRevisionConflictError);
  });
});
