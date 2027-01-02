import { describe, expect, test } from 'bun:test';
import { Hono, type MiddlewareHandler } from 'hono';
import { AppException } from '../../../src/exceptions/app-exception.js';
import type { AuthVariables } from '../../../src/middleware/auth.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import type { WorkspaceVariables } from '../../../src/middleware/workspace.js';
import { summarizeToolResult } from '../../../src/modules/chat/agent/run-tool-observer.js';
import { deleteConversationInTransaction } from '../../../src/modules/chat/chat-delete.transactions.js';
import {
  DRAFT_TOOL_NAMES,
  extractDraftIdsFromToolCalls,
} from '../../../src/modules/chat/chat-draft-status.helper.js';
import type { ChatRepository, ConversationRecord } from '../../../src/modules/chat/chat.dto.js';
import { toConversationResource } from '../../../src/modules/chat/chat.resource.js';
import { createChatRouter } from '../../../src/modules/chat/chat.route.js';
import { conversationRowSchema } from '../../../src/modules/chat/chat.schemas.js';
import {
  deleteConversation,
  getConversationDetail,
  listConversations,
  pinConversation,
} from '../../../src/modules/chat/chat.service.js';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '99999999-9999-4999-8999-999999999999';
const WORKSPACE_A = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WORKSPACE_B = 'bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CONV_1 = '22222222-2222-4222-8222-222222222222';
const CONV_2 = '33333333-3333-4333-8333-333333333333';
const CONV_3 = '44444444-4444-4444-8444-444444444444';
const RUN_ID = '55555555-5555-4555-8555-555555555555';
const MSG_ID = '66666666-6666-4666-8666-666666666666';

function sortPinnedFirst(rows: readonly ConversationRecord[]): ConversationRecord[] {
  return [...rows].sort((a, b) => {
    const ap = a.pinned_at ?? null;
    const bp = b.pinned_at ?? null;
    if (ap !== null && bp !== null) {
      if (ap !== bp) return bp.localeCompare(ap);
    } else if (ap !== null) {
      return -1;
    } else if (bp !== null) {
      return 1;
    }
    return b.updated_at.localeCompare(a.updated_at);
  });
}

function makeConversation(overrides: Partial<ConversationRecord> = {}): ConversationRecord {
  return {
    id: CONV_1,
    user_id: OWNER_ID,
    workspace_id: WORKSPACE_A,
    title: 'Percakapan Uji',
    status: 'active',
    mode: 'manual',
    pinned_at: null,
    metadata: {},
    created_at: '2027-01-01T08:00:00.000Z',
    updated_at: '2027-01-01T09:00:00.000Z',
    ...overrides,
  };
}

function createFakeSessionRepo(options: {
  readonly initial?: readonly ConversationRecord[];
  readonly activeRunConversationIds?: ReadonlySet<string>;
} = {}) {
  const store = new Map<string, ConversationRecord>(
    (options.initial ?? [makeConversation()]).map((row) => [row.id, row]),
  );
  const activeRunConversationIds = options.activeRunConversationIds ?? new Set<string>();

  const repo: ChatRepository = {
    async createConversation() { throw new AppException(500, 'unused'); },
    async listConversations(userId, workspaceId, limit) {
      const matching = [...store.values()].filter(
        (row) => row.user_id === userId && row.workspace_id === workspaceId,
      );
      return sortPinnedFirst(matching).slice(0, limit);
    },
    async findConversationById(id, userId, workspaceId) {
      const row = store.get(id);
      if (!row || row.user_id !== userId || row.workspace_id !== workspaceId) return null;
      return row;
    },
    async pinConversation(id, userId, workspaceId, pinned) {
      const row = store.get(id);
      if (!row || row.user_id !== userId || row.workspace_id !== workspaceId) return null;
      const updated: ConversationRecord = {
        ...row,
        pinned_at: pinned ? '2027-01-02T10:00:00.000Z' : null,
      };
      store.set(id, updated);
      return updated;
    },
    async deleteConversation(id, userId, workspaceId) {
      const row = store.get(id);
      if (!row || row.user_id !== userId || row.workspace_id !== workspaceId) return false;
      if (activeRunConversationIds.has(id)) {
        throw new AppException(409, 'Percakapan tidak dapat dihapus selama agen masih berjalan.');
      }
      return store.delete(id);
    },
    async listMessages() { return []; },
    async findLatestRunForConversation() { return null; },
    async findExistingRunByIdempotencyKey() { return null; },
    async countRunsSince() { return 0; },
    async enqueueMessageRunAtomic() { throw new AppException(500, 'unused'); },
    async findRunById() { return null; },
    async listToolCallsForRun() { return []; },
    async cancelRun() { return null; },
    async listRunEventsAfter() { return []; },
  };

  return { repo, store };
}

function createTestApp(options: {
  readonly repo: ChatRepository;
  readonly userId?: string;
  readonly workspaceId?: string;
  readonly strictAuthMiddleware?: MiddlewareHandler<{ Variables: AuthVariables }>;
}) {
  const app = new Hono();
  app.onError(errorHandler);
  const userId = options.userId ?? OWNER_ID;
  const workspaceId = options.workspaceId ?? WORKSPACE_A;

  const authMiddleware: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
    c.set('user', { id: userId, email: 'owner@example.com', role: 'authenticated' });
    c.set('accessToken', 'fake');
    await next();
  };
  const workspaceMiddleware: MiddlewareHandler<{ Variables: WorkspaceVariables }> = async (c, next) => {
    c.set('workspaceId', workspaceId);
    c.set('workspace', {
      id: workspaceId,
      owner_id: userId,
      name: 'Test WS',
      slug: 'test-ws',
      is_default: true,
      created_at: '2027-01-01T00:00:00.000Z',
      updated_at: '2027-01-01T00:00:00.000Z',
    });
    await next();
  };

  app.route(
    '/api/chat',
    createChatRouter({
      repo: options.repo,
      authMiddleware,
      strictAuthMiddleware: options.strictAuthMiddleware,
      workspaceMiddleware,
    }),
  );
  return app;
}

describe('conversation session management', () => {
  test('conversationRowSchema defaults missing pinned_at to null and resource serializes pinned_at', () => {
    const base = {
      id: CONV_1,
      user_id: OWNER_ID,
      workspace_id: WORKSPACE_A,
      title: 'Halo',
      status: 'active' as const,
      mode: 'manual' as const,
      metadata: {},
      created_at: '2027-01-01T08:00:00.000Z',
      updated_at: '2027-01-01T09:00:00.000Z',
    };
    const withoutPin = conversationRowSchema.parse(base);
    expect(withoutPin.pinned_at).toBeNull();
    expect(toConversationResource(withoutPin).pinned_at).toBeNull();

    const datePin = new Date('2027-01-02T12:30:00.000Z');
    const withDatePin = conversationRowSchema.parse({ ...base, pinned_at: datePin });
    expect(withDatePin.pinned_at).toBe('2027-01-02T12:30:00.000Z');
    expect(toConversationResource(withDatePin).pinned_at).toBe('2027-01-02T12:30:00.000Z');

    const withNullPin = conversationRowSchema.parse({ ...base, pinned_at: null });
    expect(withNullPin.pinned_at).toBeNull();
  });

  test('pin and unpin preserve updated_at and enforce owner/workspace isolation', async () => {
    const originalUpdatedAt = '2027-01-01T09:00:00.000Z';
    const { repo, store } = createFakeSessionRepo({
      initial: [makeConversation({ updated_at: originalUpdatedAt })],
    });
    const app = createTestApp({ repo });
    const otherUserApp = createTestApp({ repo, userId: OTHER_USER_ID });
    const otherWsApp = createTestApp({ repo, workspaceId: WORKSPACE_B });

    const pinRes = await app.request(`/api/chat/conversations/${CONV_1}/pin`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: true }),
    });
    expect(pinRes.status).toBe(200);
    const pinBody = (await pinRes.json()) as { data: { pinned_at: string | null; updated_at: string } };
    expect(pinBody.data.pinned_at).toBe('2027-01-02T10:00:00.000Z');
    expect(pinBody.data.updated_at).toBe(originalUpdatedAt);
    expect(store.get(CONV_1)?.updated_at).toBe(originalUpdatedAt);

    const unpinRes = await app.request(`/api/chat/conversations/${CONV_1}/pin`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: false }),
    });
    expect(unpinRes.status).toBe(200);
    const unpinBody = (await unpinRes.json()) as { data: { pinned_at: string | null; updated_at: string } };
    expect(unpinBody.data.pinned_at).toBeNull();
    expect(unpinBody.data.updated_at).toBe(originalUpdatedAt);

    for (const isolatedApp of [otherUserApp, otherWsApp]) {
      const res = await isolatedApp.request(`/api/chat/conversations/${CONV_1}/pin`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pinned: true }),
      });
      expect(res.status).toBe(404);
    }

    await expect(pinConversation(CONV_2, OWNER_ID, WORKSPACE_A, true, repo)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  test('PATCH /conversations/:id/pin rejects invalid UUID, invalid JSON, non-boolean, and extra fields', async () => {
    const { repo } = createFakeSessionRepo();
    const app = createTestApp({ repo });

    const invalidUuid = await app.request('/api/chat/conversations/not-a-uuid/pin', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: true }),
    });
    expect(invalidUuid.status).toBe(400);

    const invalidJson = await app.request(`/api/chat/conversations/${CONV_1}/pin`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    });
    expect(invalidJson.status).toBe(400);

    for (const body of [{}, { pinned: 'true' }, { pinned: true, extra: 1 }]) {
      const res = await app.request(`/api/chat/conversations/${CONV_1}/pin`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(400);
    }
  });

  test('listConversations returns pinned conversations first then updated_at desc', async () => {
    const { repo } = createFakeSessionRepo({
      initial: [
        makeConversation({
          id: CONV_1,
          title: 'Unpinned Terbaru',
          pinned_at: null,
          updated_at: '2027-01-02T12:00:00.000Z',
        }),
        makeConversation({
          id: CONV_2,
          title: 'Pinned Lama',
          pinned_at: '2027-01-01T10:00:00.000Z',
          updated_at: '2027-01-01T08:00:00.000Z',
        }),
        makeConversation({
          id: CONV_3,
          title: 'Pinned Baru',
          pinned_at: '2027-01-02T09:00:00.000Z',
          updated_at: '2027-01-01T07:00:00.000Z',
        }),
      ],
    });

    const items = await listConversations(OWNER_ID, WORKSPACE_A, 20, repo);
    expect(items.map((item) => item.id)).toEqual([CONV_3, CONV_2, CONV_1]);
  });

  test('deleteConversationInTransaction locks row, guards active runs, and isolates scope', async () => {
    const runScenario = async (rows: { readonly exists?: boolean; readonly activeRun?: boolean }) => {
      const queries: { text: string; values: readonly unknown[] }[] = [];
      const promise = deleteConversationInTransaction(
        {
          async query(text, values = []) {
            queries.push({ text, values });
            if (text.includes('for update')) {
              return rows.exists === false ? [] : [{ id: CONV_1 }];
            }
            if (text.includes('from public.agent_runs')) {
              return rows.activeRun ? [{ id: RUN_ID }] : [];
            }
            if (text.startsWith('delete from public.conversations')) {
              return [{ id: CONV_1 }];
            }
            return [];
          },
        },
        CONV_1,
        OWNER_ID,
        WORKSPACE_A,
      );
      return { queries, promise };
    };

    const ok = await runScenario({});
    expect(await ok.promise).toBe(true);
    expect(ok.queries.some((q) => q.text.includes('pg_advisory_xact_lock'))).toBe(true);
    const lockQuery = ok.queries.find((q) => q.text.includes('for update'));
    expect(lockQuery?.values).toEqual([CONV_1, OWNER_ID, WORKSPACE_A]);
    const runQuery = ok.queries.find((q) => q.text.includes('from public.agent_runs'));
    expect(runQuery?.text).toContain("'waiting_input'");
    const delQuery = ok.queries.find((q) => q.text.startsWith('delete'));
    expect(delQuery?.values).toEqual([CONV_1, OWNER_ID, WORKSPACE_A]);

    const missing = await runScenario({ exists: false });
    expect(await missing.promise).toBe(false);
    expect(missing.queries.some((q) => q.text.startsWith('delete'))).toBe(false);
    expect(missing.queries.some((q) => q.text.includes('from public.agent_runs'))).toBe(false);

    const active = await runScenario({ activeRun: true });
    await expect(active.promise).rejects.toMatchObject({
      statusCode: 409,
      message: 'Percakapan tidak dapat dihapus selama agen masih berjalan.',
    });
    expect(active.queries.some((q) => q.text.startsWith('delete'))).toBe(false);
  });

  test('DELETE /conversations/:id uses strict auth, guards active run 409, and isolates owner/workspace', async () => {
    let strictAuthCalls = 0;
    const strictAuthMiddleware: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
      strictAuthCalls += 1;
      c.set('user', { id: OWNER_ID, email: 'owner@example.com', role: 'authenticated' });
      c.set('accessToken', 'strict-token');
      await next();
    };

    const { repo, store } = createFakeSessionRepo({
      initial: [
        makeConversation({ id: CONV_1 }),
        makeConversation({ id: CONV_2 }),
      ],
      activeRunConversationIds: new Set([CONV_2]),
    });
    const app = createTestApp({ repo, strictAuthMiddleware });
    const otherUserApp = createTestApp({ repo, userId: OTHER_USER_ID });
    const otherWsApp = createTestApp({ repo, workspaceId: WORKSPACE_B });

    const crossUser = await otherUserApp.request(`/api/chat/conversations/${CONV_1}`, {
      method: 'DELETE',
    });
    expect(crossUser.status).toBe(404);

    const crossWs = await otherWsApp.request(`/api/chat/conversations/${CONV_1}`, {
      method: 'DELETE',
    });
    expect(crossWs.status).toBe(404);

    const invalidId = await app.request('/api/chat/conversations/invalid', {
      method: 'DELETE',
    });
    expect(invalidId.status).toBe(400);

    const activeRes = await app.request(`/api/chat/conversations/${CONV_2}`, {
      method: 'DELETE',
    });
    expect(activeRes.status).toBe(409);
    expect(store.has(CONV_2)).toBe(true);

    const okRes = await app.request(`/api/chat/conversations/${CONV_1}`, {
      method: 'DELETE',
    });
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toMatchObject({
      success: true,
      data: { deleted: true, id: CONV_1 },
    });
    expect(store.has(CONV_1)).toBe(false);
    expect(strictAuthCalls).toBe(3);

    await expect(deleteConversation(CONV_1, OWNER_ID, WORKSPACE_A, repo)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  test('summarizeToolResult preserves draft_id across all 8 draft tools even above 500 chars', () => {
    const draftId = '77777777-7777-4777-8777-777777777777';
    expect(DRAFT_TOOL_NAMES.size).toBe(8);
    for (const toolName of DRAFT_TOOL_NAMES) {
      const summary = summarizeToolResult(toolName, {
        ok: true,
        idempotent_replay: false,
        draft_id: draftId,
        action_type: 'google_calendar_event_create',
        title: 'A'.repeat(200),
        summary: 'B'.repeat(250),
        status: 'pending_review',
        duplicate_warning: null,
        auto_approved: false,
        message: 'C'.repeat(250),
      });
      expect(summary.truncated).toBeUndefined();
      expect(summary.draft_id).toBe(draftId);
      expect(summary.status).toBe('pending_review');
    }
  });

  test('summarizeToolResult scrubs secrets, newlines, and control chars across all draft tools without fallback text', () => {
    const draftId = '77777777-7777-4777-8777-777777777777';
    for (const toolName of DRAFT_TOOL_NAMES) {
      const scrubbed = summarizeToolResult(toolName, {
        ok: true,
        draft_id: draftId,
        action_type: 'google_doc_edit_text',
        title: 'PO\tKopi\r\n\u202eBearer secret_tok_123',
        summary: 'Edit\nPeringatan: https://docs.google.com/s?token=abc\u0007',
        status: 'pending_review',
        duplicate_warning: 'Mirip sk-1234567890abcdef\n\u0000',
        message: 'Ok api_key=abc123\ngsk_1234567890abcdef',
      });
      expect(scrubbed.title).toBe('PO Kopi Bearer [redacted]');
      expect(scrubbed.summary).toBe('Edit Peringatan: [url]');
      expect(scrubbed.duplicate_warning).toBe('Mirip [redacted]');
      expect(scrubbed.message).toBe('Ok api_key=[redacted] [redacted]');

      const failed = summarizeToolResult(toolName, {
        ok: false,
        error: 'Gagal\r\npostgres://admin:pass@db.internal/app\u202e AIza1234567890abcdef',
      });
      expect(failed.error).toBe('Gagal [url] [redacted]');

      const empty = summarizeToolResult(toolName, {
        ok: true,
        draft_id: draftId,
        title: '',
        summary: '   \r\n\t\u202e  ',
        duplicate_warning: 'Job execution failed.',
        error: '\u0000\u0007',
        message: 'Job execution failed.',
      });
      expect(empty.title).toBeUndefined();
      expect(empty.summary).toBeUndefined();
      expect(empty.duplicate_warning).toBeNull();
      expect(empty.error).toBeUndefined();
      expect(empty.message).toBeUndefined();
      expect(JSON.stringify(empty)).not.toContain('Job execution failed.');
    }
  });

  test('getConversationDetail hydrates draft_statuses for Google Calendar and Workspace draft tools', async () => {
    const gcalDraftId = '88888888-8888-4888-8888-888888888888';
    const docDraftId = '99999999-9999-4999-8999-999999999999';
    const nowIso = '2027-01-02T10:00:00.000Z';
    const toolCalls = [
      {
        id: 'tc-cal',
        run_id: RUN_ID,
        user_id: OWNER_ID,
        workspace_id: WORKSPACE_A,
        tool_call_id: 'call-cal',
        tool_name: 'draft_google_calendar_event_create',
        step_number: 1,
        status: 'completed' as const,
        args: {},
        result_summary: { draft_id: gcalDraftId, status: 'pending_review' },
        error_message: null,
        latency_ms: 12,
        created_at: nowIso,
      },
      {
        id: 'tc-doc',
        run_id: RUN_ID,
        user_id: OWNER_ID,
        workspace_id: WORKSPACE_A,
        tool_call_id: 'call-doc',
        tool_name: 'draft_google_doc_edit_text',
        step_number: 2,
        status: 'completed' as const,
        args: {},
        result_summary: { draft_id: docDraftId, status: 'pending_review' },
        error_message: null,
        latency_ms: 10,
        created_at: nowIso,
      },
      {
        id: 'tc-dup',
        run_id: RUN_ID,
        user_id: OWNER_ID,
        workspace_id: WORKSPACE_A,
        tool_call_id: 'call-dup',
        tool_name: 'draft_google_doc_edit_text',
        step_number: 3,
        status: 'completed' as const,
        args: {},
        result_summary: { draft_id: docDraftId, status: 'pending_review' },
        error_message: null,
        latency_ms: 9,
        created_at: nowIso,
      },
      {
        id: 'tc-bad',
        run_id: RUN_ID,
        user_id: OWNER_ID,
        workspace_id: WORKSPACE_A,
        tool_call_id: 'call-bad',
        tool_name: 'draft_google_calendar_event_update',
        step_number: 4,
        status: 'completed' as const,
        args: {},
        result_summary: { draft_id: 'not-a-uuid' },
        error_message: null,
        latency_ms: 4,
        created_at: nowIso,
      },
    ];
    expect(extractDraftIdsFromToolCalls(toolCalls)).toEqual([gcalDraftId, docDraftId]);

    const { repo } = createFakeSessionRepo({ initial: [makeConversation()] });
    const detailRepo: ChatRepository = {
      ...repo,
      async findLatestRunForConversation() {
        return {
          id: RUN_ID,
          conversation_id: CONV_1,
          user_id: OWNER_ID,
          workspace_id: WORKSPACE_A,
          trigger_message_id: MSG_ID,
          assistant_message_id: null,
          status: 'completed',
          provider: 'openai-compatible',
          model: 'test-model',
          steps_used: 2,
          input_tokens: 1,
          output_tokens: 1,
          error_message: null,
          idempotency_key: 'run:session-drafts',
          metadata: {},
          started_at: nowIso,
          completed_at: nowIso,
          cancelled_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        };
      },
      async listToolCallsForRun() {
        return toolCalls;
      },
      async listDraftStatusesByIds(ids, userId, workspaceId) {
        expect(ids).toEqual([gcalDraftId, docDraftId]);
        expect(userId).toBe(OWNER_ID);
        expect(workspaceId).toBe(WORKSPACE_A);
        return {
          [gcalDraftId]: { status: 'approved', execution_error: null },
          [docDraftId]: { status: 'executed', execution_error: null },
        };
      },
    };

    const detail = await getConversationDetail(CONV_1, OWNER_ID, WORKSPACE_A, 50, detailRepo);
    expect(detail.draftStatuses).toEqual({
      [gcalDraftId]: { status: 'approved', execution_error: null },
      [docDraftId]: { status: 'executed', execution_error: null },
    });
  });
});
