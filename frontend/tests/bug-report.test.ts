import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createBugReport as createBugReportApi,
  listBugReports,
} from '@/features/bug-report/api/bug-reports-api';
import {
  BugReportForm,
} from '@/features/bug-report/components/bug-report-form';
import {
  BugReportList,
  BugReportsEmptyState,
  BugReportsErrorAlert,
  BugReportsLoadingSkeleton,
} from '@/features/bug-report/components/bug-reports-list-states';
import {
  BUG_DESCRIPTION_MIN,
  BUG_TITLE_MIN,
  bugReportResourceSchema,
  createBugReportRequestId,
  hasBugReportFormErrors,
  isBugReportResource,
  isBugReportsListResource,
  validateBugReportFields,
  type BugReportResource,
} from '@/features/bug-report/types/schema';
import {
  formatBugReportDate,
  getBugReportStatusMeta,
  getSafeBugReportIssueUrl,
  isBugReportInProgress,
} from '@/features/bug-report/utils/bug-report-formatters';

const REPORT: BugReportResource = {
  id: '70000000-0000-4000-8000-000000000001',
  code: 'BUG-00001',
  title: 'Tombol simpan tidak merespons',
  description: 'Saat menekan simpan, halaman tidak berubah.',
  status: 'synced',
  request_id: 'req-1',
  github_issue_number: 12,
  github_issue_url: 'https://github.com/aja-sendiri/artha/issues/12',
  error_message: null,
  synced_at: '2026-12-30T10:00:00.000Z',
  created_at: '2026-12-30T10:00:00.000Z',
  updated_at: '2026-12-30T10:00:00.000Z',
};

describe('bug-report validation helpers', () => {
  test('accepts valid title and description within bounds', () => {
    expect(
      hasBugReportFormErrors(
        validateBugReportFields({
          title: 'Tombol simpan rusak',
          description: 'Saat menekan simpan, halaman tidak berubah.',
        }),
      ),
    ).toBe(false);
  });

  test('rejects short, long, and empty fields with Indonesian messages', () => {
    const errors = validateBugReportFields({ title: 'ab', description: 'pendek' });
    expect(errors.title).toContain(`minimal ${BUG_TITLE_MIN}`);
    expect(errors.description).toContain(`minimal ${BUG_DESCRIPTION_MIN}`);
    expect(validateBugReportFields({ title: '   ', description: '   ' }).title).toBeDefined();
    expect(
      validateBugReportFields({ title: 'x'.repeat(121), description: 'Deskripsi valid.' }).title,
    ).toContain('maksimal');
    expect(
      validateBugReportFields({ title: 'Judul valid', description: 'x'.repeat(4001) }).description,
    ).toContain('maksimal');
  });

  test('creates unique request ids', () => {
    const first = createBugReportRequestId();
    const second = createBugReportRequestId();
    expect(first.length).toBeGreaterThan(8);
    expect(first).not.toBe(second);
  });
});

describe('bug-report API and schemas', () => {
  test('validates report resources and list payloads', () => {
    expect(bugReportResourceSchema.safeParse(REPORT).success).toBe(true);
    expect(isBugReportResource(REPORT)).toBe(true);
    expect(isBugReportResource({ ...REPORT, status: 'unknown' })).toBe(false);
    expect(isBugReportsListResource({ items: [REPORT] })).toBe(true);
    expect(isBugReportsListResource({ items: [{ ...REPORT, id: 'not-a-uuid' }] })).toBe(false);
  });

  test('routes list and create calls through apiRequest with workspace and payload', async () => {
    const calls: Array<{ path: string; options: unknown }> = [];
    const fakeRequest = (async (path: string, validator: (value: unknown) => boolean, options: unknown) => {
      calls.push({ path, options });
      if (validator(Array.isArray([REPORT]) ? { items: [REPORT] } : null)) {
        return { items: [REPORT] };
      }
      return REPORT;
    }) as unknown as Parameters<typeof listBugReports>[1];

    const list = await listBugReports({ workspaceId: 'ws-1', limit: 10 }, fakeRequest);
    expect(list.items).toHaveLength(1);
    expect(calls[0]?.path).toBe('/api/bug-reports?limit=10');

    const created = await createBugReportApi(
      'ws-1',
      { title: 'Judul valid', description: 'Deskripsi bug yang lengkap.', request_id: 'req-9' },
      fakeRequest,
    );
    expect(created.code).toBe('BUG-00001');
    const createCall = calls[1];
    expect(createCall?.path).toBe('/api/bug-reports');
    const options = createCall?.options as { method: string; body: string; workspaceId: string };
    expect(options.method).toBe('POST');
    expect(options.workspaceId).toBe('ws-1');
    expect(JSON.parse(options.body)).toEqual({
      title: 'Judul valid',
      description: 'Deskripsi bug yang lengkap.',
      request_id: 'req-9',
    });
  });
});

describe('bug-report formatters', () => {
  test('maps statuses and rejects unsafe issue URLs', () => {
    expect(getBugReportStatusMeta('queued').label).toBe('Menunggu diproses');
    expect(getBugReportStatusMeta('synced').variant).toBe('default');
    expect(isBugReportInProgress('queued')).toBe(true);
    expect(isBugReportInProgress('failed')).toBe(false);
    expect(getSafeBugReportIssueUrl(REPORT)).toBe('https://github.com/aja-sendiri/artha/issues/12');
    expect(
      getSafeBugReportIssueUrl({ ...REPORT, github_issue_url: 'javascript:alert(1)' }),
    ).toBeNull();
    expect(formatBugReportDate('bukan-tanggal')).toBe('bukan-tanggal');
  });
});

describe('bug-report components', () => {
  test('renders the form with accessible labels and counters', () => {
    const html = renderToStaticMarkup(
      createElement(BugReportForm, {
        activeWorkspaceId: 'ws-1',
        isRefreshing: false,
        onSubmit: async () => ({ ok: true, error: null }),
      }),
    );
    expect(html).toContain('for="bug-report-title"');
    expect(html).toContain('for="bug-report-description"');
    expect(html).toContain('Kirim laporan bug');
    expect(html).not.toContain('—');
  });

  test('renders list, empty, loading, and error states', () => {
    const listHtml = renderToStaticMarkup(createElement(BugReportList, { items: [REPORT] }));
    expect(listHtml).toContain('Terkirim ke GitHub');
    expect(listHtml).toContain('BUG-00001');
    expect(listHtml).toContain('#12');

    const failedHtml = renderToStaticMarkup(
      createElement(BugReportList, {
        items: [
          {
            ...REPORT,
            status: 'failed',
            github_issue_number: null,
            github_issue_url: null,
            error_message: 'Integrasi GitHub belum dikonfigurasi.',
          },
        ],
      }),
    );
    expect(failedHtml).toContain('Perlu ditinjau');
    expect(failedHtml).toContain('Integrasi GitHub belum dikonfigurasi.');

    expect(
      renderToStaticMarkup(createElement(BugReportsEmptyState, { onStartReport: () => undefined })),
    ).toContain('Belum ada laporan bug');
    expect(renderToStaticMarkup(createElement(BugReportsLoadingSkeleton))).toContain(
      'aria-busy="true"',
    );
    const errorHtml = renderToStaticMarkup(
      createElement(BugReportsErrorAlert, { message: 'Gagal memuat.', onRetry: () => undefined }),
    );
    expect(errorHtml).toContain('Gagal memuat.');
    expect(errorHtml).toContain('Coba lagi');
  });
});
