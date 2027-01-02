import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { apiRequest, type ApiRequestOptions } from '@/lib/api-client';
import {
  createBugReport as createBugReportApi,
  getBugReportScreenshotDownloadUrl,
  listBugReports,
  retryBugReport as retryBugReportApi,
} from '@/features/bug-report/api/bug-reports-api';
import {
  BugReportForm,
} from '@/features/bug-report/components/bug-report-form';
import { BugReportScreenshotField } from '@/features/bug-report/components/bug-report-screenshot-field';
import { BugScreenshotPreviewBody } from '@/features/bug-report/components/bug-screenshot-preview-dialog';
import { Dialog } from '@/components/ui/dialog';
import { BugReportListFilter } from '@/features/bug-report/components/bug-report-list-filter';
import {
  BUG_REPORT_STATUS_FILTER_OPTIONS,
  filterBugReports,
} from '@/features/bug-report/utils/bug-report-filters';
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
  validateBugReportScreenshot,
  type BugReportResource,
} from '@/features/bug-report/types/schema';
import {
  extractClipboardImageFile,
  formatBugReportDate,
  formatBugReportFileSize,
  getBugReportCategoryLabel,
  getBugReportStatusMeta,
  getSafeBugReportIssueUrl,
  isBugReportInProgress,
  resolveBugScreenshotPreviewUrls,
} from '@/features/bug-report/utils/bug-report-formatters';

const REPORT: BugReportResource = {
  id: '70000000-0000-4000-8000-000000000001',
  code: 'BUG-00001',
  title: 'Tombol simpan tidak merespons',
  description: 'Saat menekan simpan, halaman tidak berubah.',
  category: 'ui',
  page_url: 'http://localhost:5173/approvals',
  user_agent: 'Mozilla/5.0 Test',
  status: 'synced',
  request_id: 'req-1',
  github_issue_number: 12,
  github_issue_url: 'https://github.com/aja-sendiri/artha/issues/12',
  error_message: null,
  synced_at: '2026-12-30T10:00:00.000Z',
  retry_count: 0,
  screenshot: null,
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
          category: 'ui',
        }),
      ),
    ).toBe(false);
    const missingCategory = validateBugReportFields({
      title: 'Tombol simpan rusak',
      description: 'Saat menekan simpan, halaman tidak berubah.',
      category: '',
    });
    expect(missingCategory.category).toBe('Pilih kategori bug terlebih dahulu.');
    expect(hasBugReportFormErrors(missingCategory)).toBe(true);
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
    expect(
      isBugReportResource({
        ...REPORT,
        screenshot: { file_name: 'bukti.png', mime_type: 'image/png', file_size: 1024 },
      }),
    ).toBe(true);
    expect(
      isBugReportResource({
        ...REPORT,
        screenshot: { file_name: 'skrip.svg', mime_type: 'image/svg+xml', file_size: 1024 },
      }),
    ).toBe(false);
    expect(isBugReportsListResource({ items: [REPORT] })).toBe(true);
    expect(isBugReportsListResource({ items: [{ ...REPORT, id: 'not-a-uuid' }] })).toBe(false);
  });

  test('routes list and create calls through apiRequest with workspace and payload', async () => {
    const calls: Array<{ path: string; options: unknown }> = [];
    const fakeRequest: typeof apiRequest = async <T>(
      path: string,
      validator: (value: unknown) => value is T,
      options?: ApiRequestOptions,
    ): Promise<T> => {
      calls.push({ path, options });
      const candidate = path.includes('retry') || options?.body !== undefined
        ? REPORT
        : { items: [REPORT] };
      if (!validator(candidate)) {
        throw new Error('Unexpected fake response shape');
      }
      return candidate;
    };

    const list = await listBugReports({ workspaceId: 'ws-1', limit: 10 }, fakeRequest);
    expect(list.items).toHaveLength(1);
    expect(calls[0]?.path).toBe('/api/bug-reports?limit=10');

    const created = await createBugReportApi(
      'ws-1',
      {
        title: 'Judul valid',
        description: 'Deskripsi bug yang lengkap.',
        category: 'chat',
        page_url: 'http://localhost:5173/chat',
        user_agent: 'Mozilla/5.0 Test',
        request_id: 'req-9',
      },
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
      category: 'chat',
      page_url: 'http://localhost:5173/chat',
      user_agent: 'Mozilla/5.0 Test',
      request_id: 'req-9',
    });

    const screenshot = new File(['png'], 'bukti.png', { type: 'image/png' });
    await createBugReportApi(
      'ws-1',
      {
        title: 'Judul valid',
        description: 'Deskripsi bug yang lengkap.',
        category: 'ui',
        page_url: 'http://localhost:5173/chat',
        user_agent: 'Mozilla/5.0 Test',
        request_id: 'req-10',
        screenshot,
      },
      fakeRequest,
    );
    const uploadOptions = calls[2]?.options as {
      method: string;
      body: FormData;
      headers?: unknown;
      workspaceId: string;
    };
    expect(uploadOptions.method).toBe('POST');
    expect(uploadOptions.workspaceId).toBe('ws-1');
    expect(uploadOptions.headers).toBeUndefined();
    expect(uploadOptions.body).toBeInstanceOf(FormData);
    expect(uploadOptions.body.get('title')).toBe('Judul valid');
    expect(uploadOptions.body.get('category')).toBe('ui');
    expect(uploadOptions.body.get('request_id')).toBe('req-10');
    expect(uploadOptions.body.get('page_url')).toBe('http://localhost:5173/chat');
    expect(uploadOptions.body.get('screenshot')).toBeInstanceOf(File);

    const retried = await retryBugReportApi('ws-1', REPORT.id, fakeRequest);
    expect(retried.id).toBe(REPORT.id);
    expect(calls[3]?.path).toBe(`/api/bug-reports/${REPORT.id}/retry`);
    const retryOptions = calls[3]?.options as { method: string; workspaceId: string };
    expect(retryOptions.method).toBe('POST');
    expect(retryOptions.workspaceId).toBe('ws-1');

    const download = await getBugReportScreenshotDownloadUrl('ws-1', REPORT.id, async (path, validator, requestOptions) => {
      expect(path).toBe(`/api/bug-reports/${REPORT.id}/screenshot`);
      expect(requestOptions?.method).toBe('GET');
      expect(requestOptions?.workspaceId).toBe('ws-1');
      const candidate = {
        url: 'https://storage.example.test/shot.png?token=signed',
        expires_in: 300,
        file_name: 'bukti.png',
      };
      if (!validator(candidate)) {
        throw new Error('Unexpected fake response shape');
      }
      return candidate;
    });
    expect(download.file_name).toBe('bukti.png');
  });
});

describe('bug-report screenshot validation', () => {
  test('accepts PNG, JPG, and WebP under 5 MB and rejects other types, empty, and oversized files', () => {
    expect(validateBugReportScreenshot(null)).toBeNull();
    expect(
      validateBugReportScreenshot(new File(['png'], 'a.png', { type: 'image/png' })),
    ).toBeNull();
    expect(
      validateBugReportScreenshot(new File(['jpg'], 'a.jpg', { type: 'image/jpeg' })),
    ).toBeNull();
    expect(
      validateBugReportScreenshot(new File(['webp'], 'a.webp', { type: 'image/webp' })),
    ).toBeNull();
    expect(
      validateBugReportScreenshot(new File(['gif'], 'a.gif', { type: 'image/gif' })),
    ).toContain('Format lampiran tidak didukung');
    expect(
      validateBugReportScreenshot(new File(['svg'], 'a.svg', { type: 'image/svg+xml' })),
    ).toContain('Format lampiran tidak didukung');
    expect(
      validateBugReportScreenshot(new File([], 'kosong.png', { type: 'image/png' })),
    ).toContain('kosong');
    expect(
      validateBugReportScreenshot(
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'besar.png', { type: 'image/png' }),
      ),
    ).toContain('maksimal 5 MB');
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
    expect(getBugReportCategoryLabel('ui')).toBe('Tampilan / UI');
    expect(getBugReportCategoryLabel('chat')).toBe('Chat AI');
    expect(formatBugReportDate('bukan-tanggal')).toBe('bukan-tanggal');
    expect(formatBugReportFileSize(0)).toBe('0 B');
    expect(formatBugReportFileSize(512)).toBe('512 B');
    expect(formatBugReportFileSize(2048)).toBe('2 KB');
    expect(formatBugReportFileSize(Math.round(1.5 * 1024 * 1024))).toBe('1,5 MB');
    expect(formatBugReportFileSize(5 * 1024 * 1024)).toBe('5 MB');
  });
});

describe('bug-report clipboard paste extraction', () => {
  test('extracts image files and ignores non-image pastes', () => {
    const pastedPng = new File(['png'], 'paste.png', { type: 'image/png' });
    expect(extractClipboardImageFile(null)).toBeNull();
    expect(extractClipboardImageFile({ items: [] })).toBeNull();
    expect(
      extractClipboardImageFile({
        items: [
          { kind: 'string', type: 'text/plain', getAsFile: () => null },
          {
            kind: 'file',
            type: 'application/pdf',
            getAsFile: () => new File(['pdf'], 'doc.pdf', { type: 'application/pdf' }),
          },
        ],
      }),
    ).toBeNull();
    expect(
      extractClipboardImageFile({
        items: [
          { kind: 'string', type: 'text/plain', getAsFile: () => null },
          { kind: 'file', type: 'image/png', getAsFile: () => pastedPng },
        ],
      }),
    ).toBe(pastedPng);
  });
});

describe('bug-report components', () => {
  test('renders the form with accessible labels, required empty category, disabled submit, and dropzone', () => {
    const html = renderToStaticMarkup(
      createElement(BugReportForm, {
        activeWorkspaceId: 'ws-1',
        isRefreshing: false,
        onSubmit: async () => ({ ok: true, error: null }),
      }),
    );
    expect(html).toContain('for="bug-report-title"');
    expect(html).toContain('for="bug-report-description"');
    expect(html).toContain('for="bug-report-screenshot"');
    expect(html).toContain('accept="image/png,image/jpeg,image/webp"');
    expect(html).toContain('Pilih gambar screenshot');
    expect(html).toContain('Ctrl+V');
    expect(html).toContain('bug-report-category');
    expect(html).toContain('Pilih kategori bug');
    expect(html).toContain('Wajib dipilih sebelum mengirim laporan.');
    expect(html).toContain('disabled=""');
    expect(html).toContain('issue publik');
    expect(html).toContain('Kirim laporan bug');
    expect(html).not.toContain('—');
  });

  test('renders screenshot field selected and error states cleanly', () => {
    const file = new File([new Uint8Array(Math.round(1.5 * 1024 * 1024))], 'tangkapan.png', {
      type: 'image/png',
    });
    const selectedHtml = renderToStaticMarkup(
      createElement(BugReportScreenshotField, {
        screenshot: file,
        screenshotError: null,
        onScreenshotChange: () => undefined,
        onScreenshotRemove: () => undefined,
      }),
    );
    expect(selectedHtml).toContain('tangkapan.png');
    expect(selectedHtml).toContain('1,5 MB');
    expect(selectedHtml).toContain('Perbesar pratinjau tangkapan.png');
    expect(selectedHtml).not.toContain('>Pratinjau<');
    expect(selectedHtml).toContain('aria-label="Ganti lampiran tangkapan.png"');
    expect(selectedHtml).toContain('aria-label="Hapus lampiran tangkapan.png"');
    expect(selectedHtml).toContain('size-11');
    expect(selectedHtml).not.toContain('—');

    const errorHtml = renderToStaticMarkup(
      createElement(BugReportScreenshotField, {
        screenshot: null,
        screenshotError: 'Ukuran lampiran screenshot maksimal 5 MB.',
        onScreenshotChange: () => undefined,
        onScreenshotRemove: () => undefined,
      }),
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('Ukuran lampiran screenshot maksimal 5 MB.');
    expect(errorHtml).toContain('bg-destructive-soft');
  });

  test('renders list, empty, loading, and error states', () => {
    const listHtml = renderToStaticMarkup(createElement(BugReportList, { items: [REPORT] }));
    expect(listHtml).toContain('Terkirim ke GitHub');
    expect(listHtml).toContain('BUG-00001');
    expect(listHtml).toContain('#12');
    expect(listHtml).toContain('Kategori: Tampilan / UI');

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
        onRetry: async () => ({ ok: true, error: null }),
      }),
    );
    expect(failedHtml).toContain('Perlu ditinjau');
    expect(failedHtml).toContain('Integrasi GitHub belum dikonfigurasi.');
    expect(failedHtml).toContain('text-destructive-soft-foreground');
    expect(failedHtml).not.toContain('text-red-800');
    expect(failedHtml).toContain('Kirim ulang');

    const longDescription = 'x'.repeat(300);
    const collapsedHtml = renderToStaticMarkup(
      createElement(BugReportList, {
        items: [
          { ...REPORT, id: '70000000-0000-4000-8000-000000000001', description: longDescription },
          { ...REPORT, id: '70000000-0000-4000-8000-000000000002', description: longDescription },
        ],
      }),
    );
    expect(collapsedHtml).toContain('line-clamp-3');
    expect(collapsedHtml).toContain('Selengkapnya');
    expect(collapsedHtml).toContain('aria-expanded="false"');
    expect(collapsedHtml).toContain('motion-reduce:transition-none');
    expect(collapsedHtml).toContain('min-h-11');
    const descIds = [...collapsedHtml.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1]);
    expect(descIds).toHaveLength(2);
    expect(descIds[0]).not.toBe(descIds[1]);
    expect(collapsedHtml).not.toContain('id="bug-report-description-text"');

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
    expect(errorHtml).toContain('bg-destructive-soft');
    expect(errorHtml).toContain('text-destructive-soft-foreground');
    expect(errorHtml).not.toContain('text-red-800');
    expect(errorHtml).toContain('Coba lagi');
  });
});

describe('bug-report list filters', () => {
  const REPORTS: readonly BugReportResource[] = [
    REPORT,
    {
      ...REPORT,
      id: '70000000-0000-4000-8000-000000000002',
      code: 'BUG-00002',
      title: 'Email notifikasi terlambat',
      description: 'Notifikasi masuk beberapa menit setelah aksi disetujui.',
      category: 'email',
      status: 'failed',
      github_issue_number: null,
      github_issue_url: null,
      error_message: 'Gagal mengirim ke GitHub.',
    },
    {
      ...REPORT,
      id: '70000000-0000-4000-8000-000000000003',
      code: 'BUG-00003',
      title: 'Halaman laporan bug kosong',
      description: 'Daftar laporan tidak tampil setelah memuat ulang halaman.',
      status: 'queued',
      github_issue_number: null,
      github_issue_url: null,
    },
  ];

  test('filters reports by status and keyword across code, title, and description', () => {
    expect(filterBugReports(REPORTS, '', 'all')).toHaveLength(3);
    expect(filterBugReports(REPORTS, '  ', 'all')).toHaveLength(3);
    expect(filterBugReports(REPORTS, '', 'failed').map((item) => item.code)).toEqual(['BUG-00002']);
    expect(filterBugReports(REPORTS, 'bug-00003', 'all').map((item) => item.id)).toEqual([
      REPORTS[2]?.id,
    ]);
    expect(filterBugReports(REPORTS, 'NOTIFIKASI', 'failed').map((item) => item.code)).toEqual([
      'BUG-00002',
    ]);
    expect(filterBugReports(REPORTS, 'memuat ulang', 'all').map((item) => item.code)).toEqual([
      'BUG-00003',
    ]);
    expect(filterBugReports(REPORTS, 'tombol simpan', 'queued')).toEqual([]);
    expect(filterBugReports(REPORTS, '', 'syncing')).toEqual([]);
  });

  test('offers all statuses plus an all-status option', () => {
    expect(BUG_REPORT_STATUS_FILTER_OPTIONS.map((option) => option.value)).toEqual([
      'all',
      'queued',
      'syncing',
      'synced',
      'failed',
    ]);
  });

  test('renders search and status controls with accessible labels and active clear/reset actions', () => {
    const idleHtml = renderToStaticMarkup(
      createElement(BugReportListFilter, {
        searchQuery: '',
        onSearchQueryChange: () => undefined,
        statusFilter: 'all',
        onStatusFilterChange: () => undefined,
        onResetFilters: () => undefined,
      }),
    );
    expect(idleHtml).toContain('aria-label="Cari laporan bug"');
    expect(idleHtml).toContain('aria-label="Filter status laporan bug"');
    expect(idleHtml).not.toContain('aria-label="Hapus pencarian laporan bug"');
    expect(idleHtml).not.toContain('aria-label="Reset filter"');

    const activeHtml = renderToStaticMarkup(
      createElement(BugReportListFilter, {
        searchQuery: 'email',
        onSearchQueryChange: () => undefined,
        statusFilter: 'failed',
        onStatusFilterChange: () => undefined,
        onResetFilters: () => undefined,
      }),
    );
    expect(activeHtml).toContain('aria-label="Hapus pencarian laporan bug"');
    expect(activeHtml).toContain('aria-label="Reset filter"');
    expect(activeHtml).toContain('min-h-11');
    expect(activeHtml).not.toContain('—');
  });

  test('renders a screenshot viewer action only for reports with attachments', () => {
    const withScreenshot = renderToStaticMarkup(
      createElement(BugReportList, {
        items: [
          {
            ...REPORT,
            screenshot: { file_name: 'bukti layar.png', mime_type: 'image/png', file_size: 2048 },
          },
        ],
        onOpenScreenshot: async () => ({ ok: true, error: null }),
      }),
    );
    expect(withScreenshot).toContain('Lihat lampiran (bukti layar.png)');

    const withoutHandler = renderToStaticMarkup(createElement(BugReportList, { items: [REPORT] }));
    expect(withoutHandler).not.toContain('Lihat lampiran');
  });

  test('renders a filtered zero-result empty state with a reset action', () => {
    const filteredHtml = renderToStaticMarkup(
      createElement(BugReportsEmptyState, {
        filtered: true,
        onResetFilters: () => undefined,
      }),
    );
    expect(filteredHtml).toContain('Tidak ada laporan yang cocok');
    expect(filteredHtml).toContain('Reset pencarian');
    expect(filteredHtml).not.toContain('Tulis laporan pertama');
  });
});

describe('BugScreenshotPreviewDialog URL safety', () => {
  test('rejects unsafe downloadUrl and src schemes while allowing https and blob previews', () => {
    const unsafeUrls = [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'http://evil.example.test/shot.png',
      'https://user:pass@storage.example.test/shot.png',
      'blob:https://artha.app/11111111-1111-4111-8111-111111111111',
    ];

    for (const unsafeUrl of unsafeUrls) {
      expect(
        resolveBugScreenshotPreviewUrls({
          src: unsafeUrl,
          downloadUrl: unsafeUrl,
          allowInsecureHttp: false,
        }).safeDownloadUrl,
      ).toBeNull();
    }

    expect(
      resolveBugScreenshotPreviewUrls({
        src: 'blob:https://artha.app/11111111-1111-4111-8111-111111111111',
        downloadUrl: null,
        allowInsecureHttp: false,
      }),
    ).toEqual({
      safeSrc: 'blob:https://artha.app/11111111-1111-4111-8111-111111111111',
      safeDownloadUrl: null,
    });

    const unsafeHtml = renderToStaticMarkup(
      createElement(
        Dialog,
        { open: true, onOpenChange: () => undefined },
        createElement(BugScreenshotPreviewBody, {
          src: 'javascript:alert(1)',
          downloadUrl: 'javascript:alert(1)',
          fileName: 'bukti.png',
          allowInsecureHttp: false,
          onClose: () => undefined,
        }),
      ),
    );
    expect(unsafeHtml).not.toContain('Unduh gambar');
    expect(unsafeHtml).not.toContain('javascript:');
    expect(unsafeHtml).not.toContain('<img ');
    expect(unsafeHtml).not.toContain('tetap dapat mencoba mengunduhnya');

    const safeHtml = renderToStaticMarkup(
      createElement(
        Dialog,
        { open: true, onOpenChange: () => undefined },
        createElement(BugScreenshotPreviewBody, {
          src: 'https://storage.example.test/bukti.png',
          downloadUrl: 'https://storage.example.test/bukti.png',
          fileName: 'bukti.png',
          fileSizeBytes: 2048,
          allowInsecureHttp: false,
          onClose: () => undefined,
        }),
      ),
    );
    expect(safeHtml).toContain('Unduh gambar');
    expect(safeHtml).toContain('href="https://storage.example.test/bukti.png"');
    expect(safeHtml).toContain('<img ');
  });
});
