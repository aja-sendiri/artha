import { describe, expect, test } from 'bun:test';
import { Hono, type MiddlewareHandler } from 'hono';
import { AppException } from '../../src/exceptions/app-exception.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import type { AuthVariables } from '../../src/middleware/auth.js';
import type { WorkspaceVariables } from '../../src/middleware/workspace.js';
import type {
  BugReportRecord,
  BugReportsRepository,
  CreateBugReportInputDto,
  ListBugReportsQueryDto,
} from '../../src/modules/bug-reports/bug-reports.dto.js';
import { createBugReportsRouter } from '../../src/modules/bug-reports/bug-reports.route.js';
import { createBugReport, listBugReports } from '../../src/modules/bug-reports/bug-reports.service.js';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const WS_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WS_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function createInMemoryRepo(seed: BugReportRecord[] = []): BugReportsRepository {
  const rows = [...seed];
  let seq = 1;

  return {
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
    async createForUser(userId, workspaceId, input: CreateBugReportInputDto) {
      const now = `2026-12-30T10:00:0${seq}.000Z`;
      const row: BugReportRecord = {
        id: `70000000-0000-4000-8000-00000000000${seq}`,
        user_id: userId,
        workspace_id: workspaceId,
        code: `BUG-0000${seq}`,
        title: input.title,
        description: input.description,
        status: 'queued',
        request_id: input.request_id,
        github_issue_number: null,
        github_issue_url: null,
        error_message: null,
        synced_at: null,
        created_at: now,
        updated_at: now,
      };
      seq += 1;
      rows.unshift(row);
      return row;
    },
  };
}

function buildApp(
  repo: BugReportsRepository,
  enqueued: Array<{
    bug_report_id: string;
    user_id: string;
    workspace_id: string;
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
      enqueueSync: async (payload) => {
        if (options.enqueueError !== undefined) {
          throw options.enqueueError;
        }
        enqueued.push(payload);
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
      { title: 'Tombol simpan tidak merespons', description: 'Saat menekan simpan, halaman tidak berubah.', request_id: 'req-service-1' },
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
      { title: 'Tombol simpan tidak merespons', description: 'Saat menekan simpan, halaman tidak berubah.', request_id: 'req-service-2' },
      {
        repo,
        enqueueSync: async () => {
          throw new Error('queue down');
        },
      },
    );

    expect(report.status).toBe('queued');
    const rows = await listBugReports(USER_A, WS_A, { limit: 20 }, { repo });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(report.id);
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
      { title: 'Tombol simpan tidak merespons', description: 'Saat menekan simpan, halaman tidak berubah.', request_id: 'req-same' },
      deps,
    );
    const second = await createBugReport(
      USER_A,
      WS_A,
      { title: 'Tombol simpan tidak merespons', description: 'Saat menekan simpan, halaman tidak berubah.', request_id: 'req-same' },
      deps,
    );

    expect(second.id).toBe(first.id);
    expect(enqueued).toHaveLength(1);
  });

  test('lists only the current user reports in the active workspace', async () => {
    const repo = createInMemoryRepo();
    await createBugReport(USER_A, WS_A, { title: 'Laporan A', description: 'Deskripsi laporan A yang cukup panjang.', request_id: 'req-a' }, { repo, enqueueSync: async (p) => p });
    await createBugReport(USER_B, WS_A, { title: 'Laporan B', description: 'Deskripsi laporan B yang cukup panjang.', request_id: 'req-b' }, { repo, enqueueSync: async (p) => p });
    await createBugReport(USER_A, WS_B, { title: 'Laporan C', description: 'Deskripsi laporan C yang cukup panjang.', request_id: 'req-c' }, { repo, enqueueSync: async (p) => p });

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
  });

  test('lists only own workspace reports and validates limit', async () => {
    const repo = createInMemoryRepo();
    const app = buildApp(repo, [], { authUserId: USER_A, activeWorkspaceId: WS_A });
    await repo.createForUser(USER_A, WS_A, { title: 'Laporan A', description: 'Deskripsi laporan A yang cukup panjang.', request_id: 'req-a' });
    await repo.createForUser(USER_B, WS_A, { title: 'Laporan B', description: 'Deskripsi laporan B yang cukup panjang.', request_id: 'req-b' });

    const listRes = await app.request('/api/bug-reports?limit=1');
    const listBody = await listRes.json();
    expect(listRes.status).toBe(200);
    expect(listBody.data.items).toHaveLength(1);
    expect(listBody.data.items[0].title).toBe('Laporan A');

    const badRes = await app.request('/api/bug-reports?limit=999');
    expect(badRes.status).toBe(400);
  });
});
