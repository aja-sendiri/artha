import { describe, expect, it } from 'bun:test';
import { Hono, type MiddlewareHandler } from 'hono';
import { AppException } from '../../src/exceptions/app-exception.js';
import type { AuthVariables } from '../../src/middleware/auth.js';
import type { WorkspaceVariables } from '../../src/middleware/workspace.js';
import {
  DEFAULT_DASHBOARD_LAYOUT_STATE,
  type DashboardActivityRowDto,
  type DashboardChatEventRowDto,
  type DashboardDraftEventRowDto,
  type DashboardFileEventRowDto,
  type DashboardLayoutState,
  type DashboardPendingDraftRowDto,
  type DashboardRepository,
} from '../../src/modules/dashboard/dashboard.dto.js';
import { createDashboardRouter } from '../../src/modules/dashboard/dashboard.route.js';
import { throwSanitizedDashboardDbError } from '../../src/modules/dashboard/dashboard.repository.js';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const WS_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WS_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const FIXED_NOW = new Date('2026-12-27T08:00:00.000Z');

interface SeedData {
  readonly ownership: ReadonlyArray<{ readonly workspaceId: string; readonly userId: string }>;
  readonly draftEvents: readonly (DashboardDraftEventRowDto & {
    readonly user_id: string;
    readonly workspace_id: string;
  })[];
  readonly fileEvents: readonly (DashboardFileEventRowDto & {
    readonly user_id: string;
    readonly workspace_id: string;
  })[];
  readonly chatEvents: readonly (DashboardChatEventRowDto & {
    readonly user_id: string;
    readonly workspace_id: string;
  })[];
  readonly pendingDrafts: readonly (DashboardPendingDraftRowDto & {
    readonly user_id: string;
    readonly workspace_id: string;
    readonly payload?: Record<string, unknown>;
    readonly confidence_score?: number | null;
  })[];
  readonly activities: readonly (DashboardActivityRowDto & {
    readonly user_id: string;
    readonly workspace_id: string;
    readonly metadata?: Record<string, unknown>;
  })[];
}

function createFakeRepo(seed: SeedData): {
  readonly repo: DashboardRepository;
  readonly savedLayouts: Map<string, DashboardLayoutState>;
} {
  const savedLayouts = new Map<string, DashboardLayoutState>();
  const key = (userId: string, workspaceId: string) => `${userId}:${workspaceId}`;

  const repo: DashboardRepository = {
    async workspaceExistsForOwner(workspaceId, userId) {
      return seed.ownership.some((entry) => entry.workspaceId === workspaceId && entry.userId === userId);
    },
    async countPendingDrafts(userId, workspaceId) {
      return seed.draftEvents.filter(
        (row) => row.user_id === userId && row.workspace_id === workspaceId && row.status === 'pending_review',
      ).length;
    },
    async countExecutedDrafts(userId, workspaceId) {
      return seed.draftEvents.filter(
        (row) => row.user_id === userId && row.workspace_id === workspaceId && row.status === 'executed',
      ).length;
    },
    async countLibraryFiles(userId, workspaceId) {
      return seed.fileEvents.filter(
        (row) => row.user_id === userId && row.workspace_id === workspaceId,
      ).length;
    },
    async countConversations(userId, workspaceId) {
      return seed.chatEvents.filter(
        (row) => row.user_id === userId && row.workspace_id === workspaceId,
      ).length;
    },
    async listDraftEventsSince(userId, workspaceId, status, sinceIso) {
      const sinceMs = Date.parse(sinceIso);
      return seed.draftEvents.filter(
        (row) =>
          row.user_id === userId &&
          row.workspace_id === workspaceId &&
          row.status === status &&
          Date.parse(row.timestamp) >= sinceMs,
      );
    },
    async listFileEventsSince(userId, workspaceId, sinceIso) {
      const sinceMs = Date.parse(sinceIso);
      return seed.fileEvents.filter(
        (row) =>
          row.user_id === userId &&
          row.workspace_id === workspaceId &&
          Date.parse(row.created_at) >= sinceMs,
      );
    },
    async listChatEventsSince(userId, workspaceId, sinceIso) {
      const sinceMs = Date.parse(sinceIso);
      return seed.chatEvents.filter(
        (row) =>
          row.user_id === userId &&
          row.workspace_id === workspaceId &&
          Date.parse(row.created_at) >= sinceMs,
      );
    },
    async listPendingDrafts(userId, workspaceId, limit) {
      return seed.pendingDrafts
        .filter((row) => row.user_id === userId && row.workspace_id === workspaceId)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .slice(0, limit);
    },
    async listRecentActivities(userId, workspaceId, sinceIso, limit) {
      const sinceMs = Date.parse(sinceIso);
      return seed.activities
        .filter(
          (row) =>
            row.user_id === userId &&
            row.workspace_id === workspaceId &&
            Date.parse(row.created_at) >= sinceMs,
        )
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .slice(0, limit);
    },
    async findDashboardLayout(userId, workspaceId) {
      return savedLayouts.get(key(userId, workspaceId)) ?? null;
    },
    async upsertDashboardLayout(userId, workspaceId, layout) {
      savedLayouts.set(key(userId, workspaceId), layout);
      return layout;
    },
  };

  return { repo, savedLayouts };
}

function createTestApp(
  repo: DashboardRepository,
  authUserId = USER_A,
  activeWorkspaceId = WS_A,
) {
  const app = new Hono<{ Variables: WorkspaceVariables }>();
  app.onError((err, c) => {
    if (err instanceof AppException) {
      return c.json({ success: false, message: err.message, data: null }, err.statusCode);
    }
    return c.json({ success: false, message: 'Internal error', data: null }, 500);
  });

  const authMiddleware: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
    c.set('user', { id: authUserId, email: 'test@example.com' });
    await next();
  };
  const workspaceMiddleware: MiddlewareHandler<{ Variables: WorkspaceVariables }> = async (c, next) => {
    const headerWs = c.req.header('X-Workspace-Id') ?? activeWorkspaceId;
    c.set('workspaceId', headerWs);
    await next();
  };

  app.route(
    '/api/dashboard',
    createDashboardRouter({
      repository: repo,
      authMiddleware,
      workspaceMiddleware,
      now: () => FIXED_NOW,
    }),
  );
  return app;
}

const SAMPLE_SEED: SeedData = {
  ownership: [
    { workspaceId: WS_A, userId: USER_A },
    { workspaceId: WS_B, userId: USER_B },
  ],
  draftEvents: [
    {
      user_id: USER_A,
      workspace_id: WS_A,
      status: 'pending_review',
      action_type: 'purchase_order_draft',
      timestamp: '2026-12-27T07:10:00.000Z',
    },
    {
      user_id: USER_A,
      workspace_id: WS_A,
      status: 'pending_review',
      action_type: 'invoice_draft',
      timestamp: '2026-12-25T10:00:00.000Z',
    },
    {
      user_id: USER_A,
      workspace_id: WS_A,
      status: 'pending_review',
      action_type: 'purchase_order_draft',
      timestamp: '2026-12-18T10:00:00.000Z',
    },
    {
      user_id: USER_A,
      workspace_id: WS_A,
      status: 'executed',
      action_type: 'record_sale',
      timestamp: '2026-12-27T06:30:00.000Z',
    },
    {
      user_id: USER_A,
      workspace_id: WS_A,
      status: 'executed',
      action_type: 'record_sale',
      timestamp: '2026-12-19T06:30:00.000Z',
    },
    {
      user_id: USER_B,
      workspace_id: WS_B,
      status: 'pending_review',
      action_type: 'record_purchase',
      timestamp: '2026-12-27T07:30:00.000Z',
    },
  ],
  fileEvents: [
    {
      user_id: USER_A,
      workspace_id: WS_A,
      source_type: 'pdf',
      created_at: '2026-12-27T05:00:00.000Z',
    },
    {
      user_id: USER_A,
      workspace_id: WS_A,
      source_type: 'xlsx',
      created_at: '2026-12-26T05:00:00.000Z',
    },
    {
      user_id: USER_B,
      workspace_id: WS_B,
      source_type: 'image',
      created_at: '2026-12-27T05:00:00.000Z',
    },
  ],
  chatEvents: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      user_id: USER_A,
      workspace_id: WS_A,
      title: 'Rekap stok mingguan',
      created_at: '2026-12-27T04:00:00.000Z',
    },
    {
      id: '44444444-4444-4444-8444-444444444444',
      user_id: USER_A,
      workspace_id: WS_A,
      title: 'Cek tagihan jatuh tempo',
      created_at: '2026-12-16T04:00:00.000Z',
    },
  ],
  pendingDrafts: [
    {
      id: '55555555-5555-4555-8555-555555555555',
      user_id: USER_A,
      workspace_id: WS_A,
      title: 'Draf PO Kopi Arabika',
      action_type: 'purchase_order_draft',
      status: 'pending_review',
      total_amount: 2_500_000,
      duplicate_warning: null,
      confidence_score: 91,
      payload: { secret_internal_key: 'must-be-stripped' },
      created_at: '2026-12-27T07:10:00.000Z',
    },
  ],
  activities: [
    {
      id: '66666666-6666-4666-8666-666666666666',
      user_id: USER_A,
      workspace_id: WS_A,
      entity_type: 'action_draft',
      entity_id: '55555555-5555-4555-8555-555555555555',
      event: 'created',
      metadata: { internal_trace: 'must-be-stripped' },
      created_at: '2026-12-27T07:10:00.000Z',
    },
  ],
};

describe('dashboard module', () => {
  it('returns workspace-scoped metrics, series buckets, breakdowns, and strips sensitive fields', async () => {
    const { repo } = createFakeRepo(SAMPLE_SEED);
    const app = createTestApp(repo, USER_A, WS_A);

    const res = await app.request('/api/dashboard?range=7d');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: Record<string, unknown> };
    expect(body.success).toBe(true);

    const data = body.data as {
      range: string;
      metrics: {
        pending: { total: number; current: number; previous: number; series: unknown[]; breakdown: Array<{ key: string; count: number }> };
        executed: { total: number; current: number; previous: number; series: unknown[] };
        files: { total: number; current: number; previous: number; series: unknown[] };
        chats: { total: number; current: number; previous: number; series: unknown[]; breakdown: Array<{ key: string; label: string }> };
      };
      pending_drafts: Array<Record<string, unknown>>;
      recent_activities: Array<Record<string, unknown>>;
      layout: unknown;
    };

    expect(data.range).toBe('7d');
    expect(data.metrics.pending.total).toBe(3);
    expect(data.metrics.pending.current).toBe(2);
    expect(data.metrics.pending.previous).toBe(1);
    expect(data.metrics.pending.series.length).toBe(14);
    expect(data.metrics.pending.breakdown[0]).toMatchObject({ key: 'purchase_order_draft', count: 1 });

    expect(data.metrics.executed.total).toBe(2);
    expect(data.metrics.executed.current).toBe(1);
    expect(data.metrics.executed.previous).toBe(1);

    expect(data.metrics.files.total).toBe(2);
    expect(data.metrics.files.current).toBe(2);
    expect(data.metrics.files.previous).toBe(0);

    expect(data.metrics.chats.total).toBe(2);
    expect(data.metrics.chats.current).toBe(1);
    expect(data.metrics.chats.previous).toBe(1);
    expect(data.metrics.chats.breakdown[0]?.label).toBe('Rekap stok mingguan');

    const draft = data.pending_drafts[0];
    expect(draft).toBeDefined();
    expect('user_id' in draft!).toBe(false);
    expect('workspace_id' in draft!).toBe(false);
    expect('payload' in draft!).toBe(false);
    expect('confidence_score' in draft!).toBe(false);
    expect(draft?.risk_level).toBe('medium');

    const activity = data.recent_activities[0];
    expect(activity).toBeDefined();
    expect('user_id' in activity!).toBe(false);
    expect('workspace_id' in activity!).toBe(false);
    expect('metadata' in activity!).toBe(false);
    expect(data.layout).toBeNull();
  });

  it('supports 24h and 3d ranges with expected bucket counts and rejects invalid range', async () => {
    const { repo } = createFakeRepo(SAMPLE_SEED);
    const app = createTestApp(repo, USER_A, WS_A);

    const resDefault = await app.request('/api/dashboard');
    expect(resDefault.status).toBe(200);
    const bodyDefault = (await resDefault.json()) as { data: { range: string; metrics: { pending: { series: unknown[]; current: number } } } };
    expect(bodyDefault.data.range).toBe('24h');
    expect(bodyDefault.data.metrics.pending.series.length).toBe(24);
    expect(bodyDefault.data.metrics.pending.current).toBe(1);

    const res24 = await app.request('/api/dashboard?range=24h');
    expect(res24.status).toBe(200);
    const body24 = (await res24.json()) as { data: { range: string; metrics: { pending: { series: unknown[]; current: number } } } };
    expect(body24.data.range).toBe('24h');
    expect(body24.data.metrics.pending.series.length).toBe(24);
    expect(body24.data.metrics.pending.current).toBe(1);

    const res3 = await app.request('/api/dashboard?range=3d');
    expect(res3.status).toBe(200);
    const body3 = (await res3.json()) as { data: { range: string; metrics: { pending: { series: unknown[]; current: number } } } };
    expect(body3.data.range).toBe('3d');
    expect(body3.data.metrics.pending.series.length).toBe(24);
    expect(body3.data.metrics.pending.current).toBe(2);

    const resBad = await app.request('/api/dashboard?range=90d');
    expect(resBad.status).toBe(400);
  });

  it('saves valid layout per workspace and rejects invalid widget payloads', async () => {
    const { repo, savedLayouts } = createFakeRepo(SAMPLE_SEED);
    const app = createTestApp(repo, USER_A, WS_A);

    const validPayload: DashboardLayoutState = {
      ...DEFAULT_DASHBOARD_LAYOUT_STATE,
      hidden: ['recent-activity'],
    };

    const saveRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPayload),
    });
    expect(saveRes.status).toBe(200);
    expect(savedLayouts.get(`${USER_A}:${WS_A}`)?.hidden).toEqual(['recent-activity']);

    const unknownWidgetRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...DEFAULT_DASHBOARD_LAYOUT_STATE,
        lg: [{ i: 'evil-widget', x: 0, y: 0, w: 1, h: 1 }],
      }),
    });
    expect(unknownWidgetRes.status).toBe(400);

    const duplicateWidgetRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...DEFAULT_DASHBOARD_LAYOUT_STATE,
        lg: [
          { i: 'kpi-pending', x: 0, y: 0, w: 1, h: 1 },
          { i: 'kpi-pending', x: 1, y: 0, w: 1, h: 1 },
        ],
      }),
    });
    expect(duplicateWidgetRes.status).toBe(400);

    const outOfBoundsRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...DEFAULT_DASHBOARD_LAYOUT_STATE,
        lg: [{ i: 'kpi-pending', x: 0, y: 0, w: 3, h: 1 }],
      }),
    });
    expect(outOfBoundsRes.status).toBe(400);

    const tooTallRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...DEFAULT_DASHBOARD_LAYOUT_STATE,
        lg: [{ i: 'kpi-pending', x: 0, y: 0, w: 1, h: 5 }],
      }),
    });
    expect(tooTallRes.status).toBe(400);

    const quickActionsResizeRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...DEFAULT_DASHBOARD_LAYOUT_STATE,
        lg: [{ i: 'quick-actions', x: 0, y: 1, w: 2, h: 1 }],
      }),
    });
    expect(quickActionsResizeRes.status).toBe(400);

    const protoRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: '{"lg":[],"md":[],"hidden":[],"__proto__":{"polluted":true}}',
    });
    expect(protoRes.status).toBe(400);
  });

  it('rejects layout save for workspace not owned by caller and GET for unowned workspace', async () => {
    const { repo } = createFakeRepo(SAMPLE_SEED);
    const app = createTestApp(repo, USER_A, WS_B);

    const getRes = await app.request('/api/dashboard?range=7d');
    expect(getRes.status).toBe(404);

    const res = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(DEFAULT_DASHBOARD_LAYOUT_STATE),
    });
    expect(res.status).toBe(404);
  });

  it('rejects oversized bodies, deeply nested JSON, forbidden nested keys, duplicate hidden IDs, and md overflow', async () => {
    const { repo } = createFakeRepo(SAMPLE_SEED);
    const app = createTestApp(repo, USER_A, WS_A);

    const oversizedRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pad: 'a'.repeat(20_000) }),
    });
    expect(oversizedRes.status).toBe(413);

    let nested = '{"a":1}';
    for (let i = 0; i < 12; i += 1) {
      nested = `{"a":${nested}}`;
    }
    const deepRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: nested,
    });
    expect(deepRes.status).toBe(400);

    const nestedProtoRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: '{"lg":[{"i":"kpi-pending","x":0,"y":0,"w":1,"h":1,"constructor":{}}],"md":[],"hidden":[]}',
    });
    expect(nestedProtoRes.status).toBe(400);

    const dupHiddenRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lg: [],
        md: [],
        hidden: ['kpi-pending', 'kpi-pending'],
      }),
    });
    expect(dupHiddenRes.status).toBe(400);

    const mdOverflowRes = await app.request('/api/dashboard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lg: [],
        md: [{ i: 'kpi-pending', x: 1, y: 0, w: 2, h: 1 }],
        hidden: [],
      }),
    });
    expect(mdOverflowRes.status).toBe(400);
  });

  it('sanitizes database errors without leaking raw Postgres message', () => {
    const originalError = console.error;
    const logs: string[] = [];
    console.error = (...args: unknown[]) => {
      logs.push(args.map((item) => String(item)).join(' '));
    };

    try {
      expect(() =>
        throwSanitizedDashboardDbError(
          'countPendingDrafts',
          { code: '42P01', message: 'secret schema details relation action_drafts' },
          'Gagal memuat jumlah persetujuan.',
        ),
      ).toThrow('Gagal memuat jumlah persetujuan.');
    } finally {
      console.error = originalError;
    }

    expect(logs.join(' ')).toContain('42P01');
    expect(logs.join(' ')).not.toContain('secret schema details');
  });
});
