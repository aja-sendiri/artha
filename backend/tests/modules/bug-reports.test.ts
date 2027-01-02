import { describe, expect, test } from 'bun:test';
import { Hono, type MiddlewareHandler } from 'hono';
import { AppException } from '../../src/exceptions/app-exception.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { requireAuth, requireAuthStrict, type AuthVariables } from '../../src/middleware/auth.js';
import type { WorkspaceVariables } from '../../src/middleware/workspace.js';
import type {
  BugReportRecord,
  BugReportsRepository,
  CreateBugReportInputDto,
  ListBugReportsQueryDto,
} from '../../src/modules/bug-reports/bug-reports.dto.js';
import {
  bugReportsRoute,
  createBugReportsRouter,
} from '../../src/modules/bug-reports/bug-reports.route.js';
import { createBugReport, listBugReports } from '../../src/modules/bug-reports/bug-reports.service.js';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const WS_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WS_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function createInMemoryRepo(
  seed: BugReportRecord[] = [],
): BugReportsRepository & {
  replaceRow(updated: BugReportRecord): void;
  uploadedScreenshots: Array<{ path: string; mimeType: string; bytes: Uint8Array }>;
  removedScreenshots: string[];
  signedUrlPaths: string[];
} {
  const rows = [...seed];
  const uploadedScreenshots: Array<{ path: string; mimeType: string; bytes: Uint8Array }> = [];
  const removedScreenshots: string[] = [];
  const signedUrlPaths: string[] = [];
  const baseTime = Date.now();
  let seq = 1;

  return {
    uploadedScreenshots,
    removedScreenshots,
    signedUrlPaths,
    async countByUserSince(userId, sinceIso) {
      const since = Date.parse(sinceIso);
      return rows.filter(
        (row) =>
          row.user_id === userId && Date.parse(row.created_at) >= since,
      ).length;
    },
    async listByUser(userId, workspaceId, query) {
      return rows
        .filter((row) => row.user_id === userId && row.workspace_id === workspaceId)
        .slice(0, query.limit);
    },
    async findByRequestId(userId, workspaceId, requestId) {
      return (
        rows.find(
          (row) =>
            row.user_id === userId &&
            row.workspace_id === workspaceId &&
            row.request_id === requestId,
        ) ?? null
      );
    },
    async findById(id, userId, workspaceId) {
      return (
        rows.find(
          (row) => row.id === id && row.user_id === userId && row.workspace_id === workspaceId,
        ) ?? null
      );
    },
    async createForUser(userId, workspaceId, input: CreateBugReportInputDto) {
      if (
        rows.some(
          (row) =>
            row.user_id === userId &&
            row.workspace_id === workspaceId &&
            row.request_id === input.request_id,
        )
      ) {
        throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' });
      }
      const now = new Date(baseTime + seq * 1000).toISOString();
      const row: BugReportRecord = {
        id: `70000000-0000-4000-8000-00000000000${seq}`,
        user_id: userId,
        workspace_id: workspaceId,
        code: `BUG-0000${seq}`,
        title: input.title,
        description: input.description,
        category: input.category,
        page_url: input.page_url,
        user_agent: input.user_agent,
        status: 'queued',
        request_id: input.request_id,
        github_issue_number: null,
        github_issue_url: null,
        error_message: null,
        synced_at: null,
        retry_count: 0,
        screenshot_path: input.screenshot_path ?? null,
        screenshot_file_name: input.screenshot?.file_name ?? null,
        screenshot_mime_type: input.screenshot?.mime_type ?? null,
        screenshot_file_size: input.screenshot?.file_size ?? null,
        created_at: now,
        updated_at: now,
      };
      seq += 1;
      rows.unshift(row);
      return row;
    },
    async markFailedById(id, userId, workspaceId, message) {
      const index = rows.findIndex(
        (row) =>
          row.id === id &&
          row.user_id === userId &&
          row.workspace_id === workspaceId &&
          row.status === 'queued' &&
          row.github_issue_url === null,
      );
      const current = rows[index];
      if (current === undefined) {
        return null;
      }
      const updated: BugReportRecord = {
        ...current,
        status: 'failed',
        error_message: message,
        updated_at: current.updated_at,
      };
      rows[index] = updated;
      return updated;
    },
    async resetFailedForRetry(id, userId, workspaceId) {      const index = rows.findIndex(
        (row) =>
          row.id === id &&
          row.user_id === userId &&
          row.workspace_id === workspaceId &&
          row.status === 'failed' &&
          row.github_issue_url === null,
      );
      const current = rows[index];
      if (current === undefined) {
        return null;
      }
      const updated: BugReportRecord = {
        ...current,
        status: 'queued',
        error_message: null,
        retry_count: current.retry_count + 1,
        updated_at: current.updated_at,
      };
      rows[index] = updated;
      return updated;
    },
    replaceRow(updated: BugReportRecord) {
      const index = rows.findIndex((row) => row.id === updated.id);
      if (index >= 0) {
        rows[index] = updated;
      }
    },
    async uploadScreenshot(path, bytes, mimeType) {
      uploadedScreenshots.push({ path, mimeType, bytes });
    },
    async removeScreenshot(path) {
      removedScreenshots.push(path);
    },
    async createScreenshotSignedUrl(path) {
      signedUrlPaths.push(path);
      return `https://storage.example.test/${path}?token=signed`;
    },
  };
}

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x01,
]);

function buildApp(
  repo: BugReportsRepository,
  enqueued: Array<{
    bug_report_id: string;
    user_id: string;
    workspace_id: string;
    idempotencyKey?: string;
  }> = [],
  options: {
    readonly enqueueError?: Error;
    readonly authUserId?: string;
    readonly activeWorkspaceId?: string;
  } = {},
) {
  const app = new Hono();
  app.onError(errorHandler);
  const authMiddleware: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
    c.set('user', { id: options.authUserId ?? USER_A, email: 'test@example.com', role: 'authenticated' });
    await next();
  };
  const workspaceMiddleware: MiddlewareHandler<{ Variables: WorkspaceVariables }> = async (
    c,
    next,
  ) => {
    c.set('workspaceId', options.activeWorkspaceId ?? WS_A);
    await next();
  };

  app.route(
    '/api/bug-reports',
    createBugReportsRouter({
      repo,
      authMiddleware,
      workspaceMiddleware,
      enqueueSync: async (payload, options) => {
        if (options?.idempotencyKey !== undefined) {
          enqueued.push({ ...payload, idempotencyKey: options.idempotencyKey });
        } else {
          enqueued.push(payload);
        }
        return payload;
      },
    }),
  );
  return app;
}

describe('bug-reports service', () => {
  test('creates a queued report and enqueues the github sync job', async () => {
    const repo = createInMemoryRepo();
    const enqueued: Array<{ bug_report_id: string; user_id: string; workspace_id: string }> = [];
    const report = await createBugReport(
      USER_A,
      WS_A,
      { title: 'Tombol simpan tidak merespons', description: 'Saat menekan simpan, halaman tidak berubah.', category: 'ui', page_url: 'http://localhost:5173/approvals', user_agent: 'Mozilla/5.0', request_id: 'req-service-1' },
      {
        repo,
        enqueueSync: async (payload) => {
          enqueued.push(payload);
          return payload;
        },
      },
    );

    expect(report.status).toBe('queued');
    expect(report.code).toBe('BUG-00001');
    expect(report.request_id).toBe('req-service-1');
    expect(enqueued).toEqual([
      { bug_report_id: report.id, user_id: USER_A, workspace_id: WS_A },
    ]);
  });

  test('keeps the saved report even when enqueue fails', async () => {
    const repo = createInMemoryRepo();
    const report = await createBugReport(
      USER_A,
      WS_A,
      { title: 'Tombol simpan tidak merespons', description: 'Saat menekan simpan, halaman tidak berubah.', category: 'ui', page_url: null, user_agent: null, request_id: 'req-service-2' },
      {
        repo,
        enqueueSync: async () => {
          throw new Error('queue down');
        },
      },
    );

    expect(report.status).toBe('failed');
    expect(report.error_message).toContain('Gagal menjadwalkan');
    const rows = await listBugReports(USER_A, WS_A, { limit: 20 }, { repo });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(report.id);
    expect(rows[0]?.status).toBe('failed');
  });

  test('create is idempotent for the same request_id without enqueueing twice', async () => {
    const repo = createInMemoryRepo();
    const enqueued: Array<{ bug_report_id: string; user_id: string; workspace_id: string }> = [];
    const deps = {
      repo,
      enqueueSync: async (payload: { bug_report_id: string; user_id: string; workspace_id: string }) => {
        enqueued.push(payload);
        return payload;
      },
    };
    const first = await createBugReport(
      USER_A,
      WS_A,
      { title: 'Tombol simpan tidak merespons', description: 'Saat menekan simpan, halaman tidak berubah.', category: 'ui', page_url: null, user_agent: null, request_id: 'req-same' },
      deps,
    );
    const second = await createBugReport(
      USER_A,
      WS_A,
      { title: 'Tombol simpan tidak merespons', description: 'Saat menekan simpan, halaman tidak berubah.', category: 'ui', page_url: null, user_agent: null, request_id: 'req-same' },
      deps,
    );

    expect(second.id).toBe(first.id);
    expect(enqueued).toHaveLength(1);
  });

  test('lists only the current user reports in the active workspace', async () => {
    const repo = createInMemoryRepo();
    await createBugReport(USER_A, WS_A, { title: 'Laporan A', description: 'Deskripsi laporan A yang cukup panjang.', category: 'other', page_url: null, user_agent: null, request_id: 'req-a' }, { repo, enqueueSync: async (p) => p });
    await createBugReport(USER_B, WS_A, { title: 'Laporan B', description: 'Deskripsi laporan B yang cukup panjang.', category: 'other', page_url: null, user_agent: null, request_id: 'req-b' }, { repo, enqueueSync: async (p) => p });
    await createBugReport(USER_A, WS_B, { title: 'Laporan C', description: 'Deskripsi laporan C yang cukup panjang.', category: 'other', page_url: null, user_agent: null, request_id: 'req-c' }, { repo, enqueueSync: async (p) => p });

    const rows = await listBugReports(USER_A, WS_A, { limit: 20 }, { repo });
    expect(rows.map((row) => row.title)).toEqual(['Laporan A']);
  });
});

describe('bug-reports route', () => {
  test('creates a report with validation, request id fallback, and enqueue', async () => {
    const repo = createInMemoryRepo();
    const enqueued: Array<{ bug_report_id: string; user_id: string; workspace_id: string }> = [];
    const app = buildApp(repo, enqueued);

    const response = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'req-header-1' },
      body: JSON.stringify({
        title: 'Tombol simpan tidak merespons',
        description: 'Saat menekan simpan, halaman tidak berubah.',
      }),
    });
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data.title).toBe('Tombol simpan tidak merespons');
    expect(body.data.status).toBe('queued');
    expect(body.data.request_id).toBe('req-header-1');
    expect(enqueued).toHaveLength(1);
  });

  test('accepts a client request_id and rejects malformed payloads', async () => {
    const repo = createInMemoryRepo();
    const app = buildApp(repo);

    const okRes = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '  Laporan   dengan spasi  ',
        description: 'Baris pertama\nBaris kedua deskripsi.',
        request_id: 'client-req-123',
      }),
    });
    const okBody = await okRes.json();
    expect(okRes.status).toBe(201);
    expect(okBody.data.title).toBe('Laporan dengan spasi');
    expect(okBody.data.request_id).toBe('client-req-123');

    const shortRes = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'ab', description: 'terlalu singkat' }),
    });
    expect(shortRes.status).toBe(400);

    const extraRes = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Judul valid',
        description: 'Deskripsi yang cukup panjang.',
        status: 'synced',
      }),
    });
    expect(extraRes.status).toBe(400);

    const longHeaderRes = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'x'.repeat(200) },
      body: JSON.stringify({
        title: 'Judul valid',
        description: 'Deskripsi yang cukup panjang.',
      }),
    });
    const longHeaderBody = await longHeaderRes.json();
    expect(longHeaderRes.status).toBe(201);
    expect(longHeaderBody.data.request_id.length).toBeLessThanOrEqual(128);
    expect(longHeaderBody.data.request_id).not.toBe('x'.repeat(200));
  });

  test('returns the existing report on a concurrent duplicate request_id race', async () => {
    const repo = createInMemoryRepo();
    const first = await createBugReport(
      USER_A,
      WS_A,
      { title: 'Laporan race', description: 'Deskripsi laporan race yang cukup panjang.', category: 'other', page_url: null, user_agent: null, request_id: 'req-race' },
      { repo, enqueueSync: async (p) => p },
    );
    const raced = await createBugReport(
      USER_A,
      WS_A,
      { title: 'Laporan race', description: 'Deskripsi laporan race yang cukup panjang.', category: 'other', page_url: null, user_agent: null, request_id: 'req-race' },
      { repo, enqueueSync: async (p) => p },
    );
    expect(raced.id).toBe(first.id);
  });

  test('lists only own workspace reports and validates limit', async () => {
    const repo = createInMemoryRepo();
    const app = buildApp(repo, [], { authUserId: USER_A, activeWorkspaceId: WS_A });
    await repo.createForUser(USER_A, WS_A, { title: 'Laporan A', description: 'Deskripsi laporan A yang cukup panjang.', category: 'other', page_url: null, user_agent: null, request_id: 'req-a' });
    await repo.createForUser(USER_B, WS_A, { title: 'Laporan B', description: 'Deskripsi laporan B yang cukup panjang.', category: 'other', page_url: null, user_agent: null, request_id: 'req-b' });

    const listRes = await app.request('/api/bug-reports?limit=1');
    const listBody = await listRes.json();
    expect(listRes.status).toBe(200);
    expect(listBody.data.items).toHaveLength(1);
    expect(listBody.data.items[0].title).toBe('Laporan A');

    const badRes = await app.request('/api/bug-reports?limit=999');
    expect(badRes.status).toBe(400);
  });

  test('retries only failed reports, re-enqueues with a retry key, and rejects others', async () => {
    const repo = createInMemoryRepo();
    const enqueued: Array<{ bug_report_id: string; user_id: string; workspace_id: string; idempotencyKey?: string }> = [];
    const app = buildApp(repo, enqueued);
    const created = await repo.createForUser(USER_A, WS_A, {
      title: 'Laporan gagal',
      description: 'Deskripsi laporan gagal yang cukup panjang.',
      category: 'ui',
      page_url: null,
      user_agent: null,
      request_id: 'req-retry',
    });
    repo.replaceRow({ ...created, status: 'failed', error_message: 'Issue GitHub belum berhasil dibuat.' });

    const retryRes = await app.request(`/api/bug-reports/${created.id}/retry`, {
      method: 'POST',
      headers: { 'X-Request-Id': 'retry-1' },
    });
    const retryBody = await retryRes.json();
    expect(retryRes.status).toBe(200);
    expect(retryBody.data.status).toBe('queued');
    expect(retryBody.data.retry_count).toBe(1);
    expect(retryBody.data.error_message).toBeNull();
    expect(enqueued.at(-1)).toEqual({
      bug_report_id: created.id,
      user_id: USER_A,
      workspace_id: WS_A,
      idempotencyKey: `bug_report_sync:${created.id}:retry:1`,
    });

    const secondRetry = await app.request(`/api/bug-reports/${created.id}/retry`, { method: 'POST' });
    expect(secondRetry.status).toBe(409);

    repo.replaceRow({
      ...retryBody.data,
      user_id: USER_A,
      workspace_id: WS_A,
      status: 'failed',
      error_message: 'Gagal lagi.',
    });
    const retryAgainRes = await app.request(`/api/bug-reports/${created.id}/retry`, { method: 'POST' });
    const retryAgainBody = await retryAgainRes.json();
    expect(retryAgainRes.status).toBe(200);
    expect(retryAgainBody.data.retry_count).toBe(2);
    expect(enqueued.at(-1)).toEqual({
      bug_report_id: created.id,
      user_id: USER_A,
      workspace_id: WS_A,
      idempotencyKey: `bug_report_sync:${created.id}:retry:2`,
    });

    const badId = await app.request('/api/bug-reports/not-a-uuid/retry', { method: 'POST' });
    expect(badId.status).toBe(400);

    const missing = await app.request('/api/bug-reports/70000000-0000-4000-8000-000000000099/retry', {
      method: 'POST',
    });
    expect(missing.status).toBe(404);
  });

  test('rejects a report when the daily per-user quota is reached', async () => {
    const repo = createInMemoryRepo();
    const app = buildApp(repo);
    for (let index = 0; index < 10; index += 1) {
      await createBugReport(
        USER_A,
        WS_A,
        { title: `Laporan ${index}`, description: 'Deskripsi laporan yang cukup panjang.', category: 'other', page_url: null, user_agent: null, request_id: `req-quota-${index}` },
        { repo, enqueueSync: async (p) => p },
      );
    }
    const res = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Laporan kelebihan',
        description: 'Deskripsi laporan yang cukup panjang.',
      }),
    });
    expect(res.status).toBe(429);
  });

  test('accepts a multipart screenshot upload, stores it, and exposes its metadata', async () => {
    const repo = createInMemoryRepo();
    const app = buildApp(repo);
    const form = new FormData();
    form.append('title', 'Tombol simpan tidak merespons');
    form.append('description', 'Saat menekan simpan, halaman tidak berubah.');
    form.append('category', 'ui');
    form.append('request_id', 'req-shot-1');
    form.append('screenshot', new File([PNG_BYTES], 'tangkapan layar.png', { type: 'image/png' }));

    const res = await app.request('/api/bug-reports', { method: 'POST', body: form });
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.screenshot).toEqual({
      file_name: 'tangkapan layar.png',
      mime_type: 'image/png',
      file_size: PNG_BYTES.byteLength,
    });
    expect(repo.uploadedScreenshots).toHaveLength(1);
    expect(repo.uploadedScreenshots[0]?.path.startsWith(`${USER_A}/${WS_A}/`)).toBe(true);
    expect(repo.uploadedScreenshots[0]?.path.endsWith('.png')).toBe(true);
    expect(repo.uploadedScreenshots[0]?.mimeType).toBe('image/png');
    expect(repo.uploadedScreenshots[0]?.bytes).toEqual(PNG_BYTES);
    expect(repo.removedScreenshots).toEqual([]);
  });

  test('accepts jpg and webp screenshots and rejects unsupported files and spoofed bytes', async () => {
    const repo = createInMemoryRepo();
    const app = buildApp(repo);
    const buildForm = (file: File | string) => {
      const form = new FormData();
      form.append('title', 'Tombol simpan tidak merespons');
      form.append('description', 'Saat menekan simpan, halaman tidak berubah.');
      form.append('screenshot', file);
      return form;
    };

    const jpegRes = await app.request('/api/bug-reports', {
      method: 'POST',
      body: buildForm(new File([JPEG_BYTES], 'foto.jpg', { type: 'image/jpeg' })),
    });
    expect(jpegRes.status).toBe(201);
    expect((await jpegRes.json()).data.screenshot.mime_type).toBe('image/jpeg');

    const webpRes = await app.request('/api/bug-reports', {
      method: 'POST',
      body: buildForm(new File([WEBP_BYTES], 'layer.webp', { type: 'image/webp' })),
    });
    expect(webpRes.status).toBe(201);
    expect((await webpRes.json()).data.screenshot.mime_type).toBe('image/webp');

    const gifRes = await app.request('/api/bug-reports', {
      method: 'POST',
      body: buildForm(new File([PNG_BYTES], 'animasi.gif', { type: 'image/gif' })),
    });
    expect(gifRes.status).toBe(400);
    expect((await gifRes.json()).message).toContain('Format lampiran tidak didukung');

    const spoofedRes = await app.request('/api/bug-reports', {
      method: 'POST',
      body: buildForm(new File([new TextEncoder().encode('<script>alert(1)</script>')], 'xss.png', { type: 'image/png' })),
    });
    expect(spoofedRes.status).toBe(400);
    expect((await spoofedRes.json()).message).toContain('tidak sesuai dengan formatnya');

    const emptyRes = await app.request('/api/bug-reports', {
      method: 'POST',
      body: buildForm(new File([], 'kosong.png', { type: 'image/png' })),
    });
    expect(emptyRes.status).toBe(400);

    const stringFieldRes = await app.request('/api/bug-reports', {
      method: 'POST',
      body: buildForm('bukan-berkas'),
    });
    expect(stringFieldRes.status).toBe(400);

    const oversizedRes = await app.request('/api/bug-reports', {
      method: 'POST',
      body: buildForm(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'besar.png', { type: 'image/png' })),
    });
    expect(oversizedRes.status).toBe(413);

    expect(repo.uploadedScreenshots).toHaveLength(2);
  });

  test('removes the uploaded screenshot when saving the report fails and on duplicate request races', async () => {
    const repo = createInMemoryRepo();
    let failNext = true;
    const failingRepo: BugReportsRepository = {
      ...repo,
      async createForUser(userId, workspaceId, input) {
        if (failNext) {
          failNext = false;
          throw new Error('db down');
        }
        return repo.createForUser(userId, workspaceId, input);
      },
    };
    const app = buildApp(failingRepo);
    const form = new FormData();
    form.append('title', 'Tombol simpan tidak merespons');
    form.append('description', 'Saat menekan simpan, halaman tidak berubah.');
    form.append('screenshot', new File([PNG_BYTES], 'gagal.png', { type: 'image/png' }));

    const failedRes = await app.request('/api/bug-reports', { method: 'POST', body: form });
    expect(failedRes.status).toBe(500);
    expect(repo.uploadedScreenshots).toHaveLength(1);
    expect(repo.removedScreenshots).toEqual([repo.uploadedScreenshots[0]?.path]);

    let lookups = 0;
    let firstRaceUploads = 0;
    const racingRepo: BugReportsRepository = {
      ...repo,
      async createForUser() {
        throw Object.assign(new Error('duplicate key value violates unique constraint'), {
          code: '23505',
        });
      },
      async findByRequestId(userId, workspaceId, requestId) {
        lookups += 1;
        if (lookups === 1) {
          return null;
        }
        firstRaceUploads = repo.uploadedScreenshots.length;
        return repo.findByRequestId(userId, workspaceId, requestId);
      },
    };
    const existing = await createBugReport(
      USER_A,
      WS_A,
      {
        title: 'Laporan lama',
        description: 'Deskripsi laporan lama yang cukup panjang.',
        category: 'other',
        page_url: null,
        user_agent: null,
        request_id: 'req-dupe',
      },
      { repo, enqueueSync: async (payload) => payload },
    );
    const duplicateForm = new FormData();
    duplicateForm.append('title', 'Laporan lama');
    duplicateForm.append('description', 'Deskripsi laporan lama yang cukup panjang.');
    duplicateForm.append('request_id', 'req-dupe');
    duplicateForm.append('screenshot', new File([PNG_BYTES], 'dupe.png', { type: 'image/png' }));
    const duplicateRes = await buildApp(racingRepo).request('/api/bug-reports', {
      method: 'POST',
      body: duplicateForm,
    });
    expect(duplicateRes.status).toBe(201);
    expect((await duplicateRes.json()).data.id).toBe(existing.id);
    expect(firstRaceUploads).toBe(2);
    expect(repo.removedScreenshots).toHaveLength(2);
  });

  test('issues signed screenshot download URLs only for the caller reports with screenshots', async () => {
    const repo = createInMemoryRepo();
    const app = buildApp(repo);
    const form = new FormData();
    form.append('title', 'Tombol simpan tidak merespons');
    form.append('description', 'Saat menekan simpan, halaman tidak berubah.');
    form.append('screenshot', new File([PNG_BYTES], 'unduh.png', { type: 'image/png' }));
    const createdRes = await app.request('/api/bug-reports', { method: 'POST', body: form });
    const created = (await createdRes.json()).data as { id: string };

    const downloadRes = await app.request(`/api/bug-reports/${created.id}/screenshot`);
    const downloadBody = await downloadRes.json();
    expect(downloadRes.status).toBe(200);
    expect(downloadBody.data).toEqual({
      url: `https://storage.example.test/${repo.uploadedScreenshots[0]?.path}?token=signed`,
      expires_in: 300,
      file_name: 'unduh.png',
    });
    expect(repo.signedUrlPaths).toHaveLength(1);

    const otherUserApp = buildApp(repo, [], { authUserId: USER_B });
    const forbiddenRes = await otherUserApp.request(`/api/bug-reports/${created.id}/screenshot`);
    expect(forbiddenRes.status).toBe(404);

    const plainRes = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Tanpa lampiran',
        description: 'Deskripsi laporan tanpa lampiran yang cukup panjang.',
      }),
    });
    const plain = (await plainRes.json()).data as { id: string; screenshot: unknown };
    expect(plain.screenshot).toBeNull();
    const plainDownloadRes = await app.request(`/api/bug-reports/${plain.id}/screenshot`);
    expect(plainDownloadRes.status).toBe(404);

    const badIdRes = await app.request('/api/bug-reports/not-a-uuid/screenshot');
    expect(badIdRes.status).toBe(400);
  });

  test('stores category and diagnostic context and rejects invalid context', async () => {
    const repo = createInMemoryRepo();
    const app = buildApp(repo);
    const okRes = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Chat tidak merespons',
        description: 'Pesan tidak terkirim saat mengirim pertanyaan.',
        category: 'chat',
        page_url: 'http://localhost:5173/chat',
        user_agent: 'Mozilla/5.0 Test',
      }),
    });
    const okBody = await okRes.json();
    expect(okRes.status).toBe(201);
    expect(okBody.data.category).toBe('chat');
    expect(okBody.data.page_url).toBe('http://localhost:5173/chat');
    expect(okBody.data.user_agent).toBe('Mozilla/5.0 Test');

    const badCategory = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Judul valid',
        description: 'Deskripsi yang cukup panjang.',
        category: 'unknown',
      }),
    });
    expect(badCategory.status).toBe(400);

    const badUrl = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Judul valid',
        description: 'Deskripsi yang cukup panjang.',
        page_url: 'javascript:alert(1)',
      }),
    });
    expect(badUrl.status).toBe(400);

    for (const unsafePageUrl of ['//evil.com', '/\\evil.com', '/chat\\foo']) {
      const unsafeRes = await app.request('/api/bug-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Judul valid',
          description: 'Deskripsi yang cukup panjang.',
          page_url: unsafePageUrl,
        }),
      });
      expect(unsafeRes.status).toBe(400);
    }

    const relativeRes = await app.request('/api/bug-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Judul valid relatif',
        description: 'Deskripsi yang cukup panjang.',
        page_url: '/approvals',
      }),
    });
    expect(relativeRes.status).toBe(201);
    expect((await relativeRes.json()).data.page_url).toBe('/approvals');
  });

  test('uses requireAuthStrict on mutation routes and requireAuth on read routes', async () => {
    for (const [method, path] of [
      ['POST', '/'],
      ['POST', '/:id/retry'],
    ] as const) {
      const handlers = bugReportsRoute.routes
        .filter((route) => route.method === method && route.path === path)
        .map((route) => route.handler);
      expect(handlers).toContain(requireAuthStrict);
      expect(handlers).not.toContain(requireAuth);
    }

    for (const [method, path] of [
      ['GET', '/'],
      ['GET', '/:id/screenshot'],
    ] as const) {
      const handlers = bugReportsRoute.routes
        .filter((route) => route.method === method && route.path === path)
        .map((route) => route.handler);
      expect(handlers).toContain(requireAuth);
      expect(handlers).not.toContain(requireAuthStrict);
    }

    const calls: string[] = [];
    const repo = createInMemoryRepo();
    const router = createBugReportsRouter({
      repo,
      enqueueSync: async (payload) => payload,
      authMiddleware: async (c, next) => {
        calls.push('auth');
        c.set('user', { id: USER_A, email: 'test@example.com', role: 'authenticated' });
        await next();
      },
      strictAuthMiddleware: async (c, next) => {
        calls.push('strictAuth');
        c.set('user', { id: USER_A, email: 'test@example.com', role: 'authenticated' });
        await next();
      },
      workspaceMiddleware: async (c, next) => {
        calls.push('workspace');
        c.set('workspaceId', WS_A);
        await next();
      },
    });
    const probe = new Hono();
    probe.onError(errorHandler);
    probe.route('/api/bug-reports', router);

    expect((await probe.request('/api/bug-reports')).status).toBe(200);
    expect(calls).toEqual(['auth', 'workspace']);

    calls.length = 0;
    expect(
      (
        await probe.request('/api/bug-reports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Tombol tidak aktif',
            description: 'Deskripsi yang cukup panjang.',
          }),
        })
      ).status,
    ).toBe(201);
    expect(calls).toEqual(['strictAuth', 'workspace']);
  });
});
