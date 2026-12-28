import { describe, expect, test } from 'bun:test';
import { Hono, type MiddlewareHandler } from 'hono';
import type { JobQueue } from '../../../src/jobs/job-queue.dto.js';
import type { AuthVariables } from '../../../src/middleware/auth.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import type { WorkspaceVariables } from '../../../src/middleware/workspace.js';
import { rewindConversationInTransaction } from '../../../src/modules/chat/chat-rewind.transactions.js';
import type { ChatRepository } from '../../../src/modules/chat/chat.dto.js';
import { createChatRouter } from '../../../src/modules/chat/chat.route.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const WORKSPACE_ID = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CONV_ID = '22222222-2222-4222-8222-222222222222';
const MESSAGE_ID = '33333333-3333-4333-8333-333333333333';

function rewind(rows: { readonly message?: boolean; readonly activeRun?: boolean }) {
  const queries: { text: string; values: readonly unknown[] }[] = [];
  const result = rewindConversationInTransaction(
    {
      async query(text, values = []) {
        queries.push({ text, values });
        if (text.includes("role = 'user'")) return rows.message === false ? [] : [{ id: MESSAGE_ID }];
        if (text.includes("in ('queued', 'running')")) return rows.activeRun ? [{ id: 'run' }] : [];
        return [];
      },
    },
    CONV_ID,
    MESSAGE_ID,
    USER_ID,
    WORKSPACE_ID,
    {} as JobQueue,
  );
  return { queries, result };
}

describe('chat rewind', () => {
  test('deletes only inside the owner scope and leaves runs in place', async () => {
    const { queries, result } = rewind({});
    expect(await result).toBe(0);
    const deletes = queries.filter(({ text }) => text.startsWith('delete'));
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.text).toContain('public.chat_messages');
    expect(deletes[0]?.values).toEqual([CONV_ID, USER_ID, WORKSPACE_ID, MESSAGE_ID]);
  });

  test('changes nothing for a foreign message or while a run is active', async () => {
    for (const [rows, status] of [
      [{ message: false }, 404],
      [{ activeRun: true }, 409],
    ] as const) {
      const { queries, result } = rewind(rows);
      await expect(result).rejects.toMatchObject({ statusCode: status });
      expect(queries.some(({ text }) => /^(delete|update|insert)/.test(text))).toBe(false);
    }
  });

  test('POST /conversations/:id/rewind validates the message id and passes the scope', async () => {
    const calls: unknown[][] = [];
    const repo = {
      async rewindConversation(...args: unknown[]) {
        calls.push(args);
        return 2;
      },
    } as unknown as ChatRepository;
    const authMiddleware: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
      c.set('user', { id: USER_ID, email: 'test@example.com', role: 'authenticated' });
      await next();
    };
    const workspaceMiddleware: MiddlewareHandler<{ Variables: WorkspaceVariables }> = async (c, next) => {
      c.set('workspaceId', WORKSPACE_ID);
      await next();
    };
    const app = new Hono();
    app.onError(errorHandler);
    app.route('/', createChatRouter({ repo, authMiddleware, workspaceMiddleware }));
    const post = (message_id: string) =>
      app.request(`/conversations/${CONV_ID}/rewind`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message_id }),
      });

    expect((await post('bukan-uuid')).status).toBe(400);
    const response = await post(MESSAGE_ID);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { cancelled_draft_count: 2 } });
    expect(calls).toEqual([[CONV_ID, MESSAGE_ID, USER_ID, WORKSPACE_ID]]);
  });
});
