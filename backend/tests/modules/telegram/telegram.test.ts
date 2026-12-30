import { describe, expect, test } from 'bun:test';
import { env } from '../../../src/config/env.js';
import { notifyPendingApprovalViaTelegram } from '../../../src/jobs/handlers/telegram-approval-notifier.js';
import { sha256Hex } from '../../../src/lib/crypto.js';
import { TelegramBlockedError } from '../../../src/lib/telegram-api.js';
import type { ActionDraftRowDto } from '../../../src/modules/approvals/approvals.dto.js';
import type {
  TelegramConnectionDto,
  TelegramRepository,
} from '../../../src/modules/telegram/telegram.dto.js';
import { toTelegramStatusResource } from '../../../src/modules/telegram/telegram.resource.js';
import {
  createTelegramLinkUrl,
  processTelegramWebhookUpdate,
  verifyTelegramWebhookSecret,
} from '../../../src/modules/telegram/telegram.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const WS_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function makeMemoryRepo() {
  let conn: TelegramConnectionDto | null = null;
  const nonces = new Map<string, { userId: string; workspaceId: string | null; consumed: boolean }>();
  const repo: TelegramRepository = {
    findByUserId: async () => conn,
    findByChatId: async (chatId) => (conn?.chat_id === chatId ? conn : null),
    saveConnection: async (input) => {
      conn = { ...input, connected_at: new Date().toISOString() };
      return conn;
    },
    updateSettings: async (_u, settings) => {
      if (conn === null) return null;
      conn = { ...conn, ...settings };
      return conn;
    },
    migrateChatId: async (oldChat, newChat) => {
      if (conn?.chat_id === oldChat) conn = { ...conn, chat_id: newChat, chat_type: 'supergroup' };
    },
    markReconnectByUserId: async (_u, message) => {
      if (conn !== null) conn = { ...conn, needs_reconnect: true, last_error: message };
    },
    markReconnectByChatId: async (chatId, message) => {
      if (conn?.chat_id === chatId) conn = { ...conn, needs_reconnect: true, last_error: message };
    },
    removeByUserId: async () => {
      conn = null;
    },
    createLinkNonce: async (input) => {
      nonces.set(input.tokenHash, {
        userId: input.userId,
        workspaceId: input.workspaceId,
        consumed: false,
      });
    },
    consumeLinkNonce: async (tokenHash) => {
      const entry = nonces.get(tokenHash);
      if (entry === undefined || entry.consumed) return null;
      entry.consumed = true;
      return { user_id: entry.userId, workspace_id: entry.workspaceId };
    },
  };
  return {
    repo,
    getConn: () => conn,
    getNonces: () => nonces,
  };
}

describe('telegram service & webhook security', () => {
  test('verifies webhook secret with timing-safe equality and fails closed', () => {
    Object.assign(env, {
      telegramBotToken: '123:TESTTOKEN',
      telegramBotUsername: 'artha_test_bot',
      telegramWebhookSecret: 'super-secret-token',
    });
    expect(() => verifyTelegramWebhookSecret('super-secret-token')).not.toThrow();
    expect(() => verifyTelegramWebhookSecret('wrong-secret')).toThrow();
    expect(() => verifyTelegramWebhookSecret(undefined)).toThrow();
  });

  test('links account via hashed single-use nonce, handles migrate and kicked events, strips chat_id', async () => {
    Object.assign(env, {
      telegramBotToken: '123:TESTTOKEN',
      telegramBotUsername: 'artha_test_bot',
      telegramWebhookSecret: 'super-secret-token',
    });
    const mem = makeMemoryRepo();
    const sent: string[] = [];
    const sender = {
      sendMessage: async (input: { textHtml: string }) => {
        sent.push(input.textHtml);
      },
    };
    const auditEvents: string[] = [];
    const audit = {
      recordAuditLog: async (entry: { event: string }) => {
        auditEvents.push(entry.event);
      },
    };

    const { url } = await createTelegramLinkUrl(
      USER_ID,
      WS_ID,
      mem.repo,
      { existsForOwner: async () => true },
    );
    const rawToken = new URL(url).searchParams.get('start')!;
    expect(mem.getNonces().has(sha256Hex(rawToken))).toBe(true);
    expect(mem.getNonces().has(rawToken)).toBe(false);

    const linked = await processTelegramWebhookUpdate(
      {
        update_id: 1,
        message: {
          chat: { id: 999888, type: 'private', first_name: 'Budi' },
          from: { id: 999888, username: 'budi_umkm', first_name: 'Budi', last_name: 'Santoso' },
          text: `/start ${rawToken}`,
        },
      },
      mem.repo,
      sender,
      audit,
      async () => WS_ID,
    );
    expect(linked.handled).toBe('connected');
    expect(auditEvents).toEqual(['telegram_connected']);
    const resource = toTelegramStatusResource(mem.getConn());
    expect(resource.connected).toBe(true);
    expect(resource.telegram_username).toBe('budi_umkm');
    expect(resource.display_name).toBe('Budi Santoso');
    expect('chat_id' in resource).toBe(false);

    const replay = await processTelegramWebhookUpdate(
      {
        update_id: 2,
        message: {
          chat: { id: 111222, type: 'private' },
          text: `/start ${rawToken}`,
        },
      },
      mem.repo,
      sender,
      audit,
      async () => WS_ID,
    );
    expect(replay.handled).toBe('invalid_nonce');

    await processTelegramWebhookUpdate(
      {
        update_id: 3,
        message: {
          chat: { id: 999888, type: 'group' },
          migrate_to_chat_id: -100999888,
        },
      },
      mem.repo,
      sender,
      audit,
      async () => WS_ID,
    );
    expect(mem.getConn()?.chat_id).toBe(-100999888);

    await processTelegramWebhookUpdate(
      {
        update_id: 4,
        my_chat_member: {
          chat: { id: -100999888, type: 'supergroup' },
          new_chat_member: { status: 'kicked' },
        },
      },
      mem.repo,
      sender,
      audit,
      async () => WS_ID,
    );
    expect(mem.getConn()?.needs_reconnect).toBe(true);
  });

  test('notifier escapes HTML, links to /approvals?draft=, and marks reconnect on 403', async () => {
    const mem = makeMemoryRepo();
    await mem.repo.saveConnection({
      user_id: USER_ID,
      chat_id: 777,
      chat_type: 'private',
      telegram_username: 'owner',
      display_name: 'Owner',
      target_workspace_id: WS_ID,
      notify_approvals: true,
      needs_reconnect: false,
      last_error: null,
    });
    const draft = {
      id: '55555555-5555-4555-8555-555555555555',
      user_id: USER_ID,
      workspace_id: WS_ID,
      title: 'PO <script>alert(1)</script>',
      summary: 'Ringkasan & detail',
    } as ActionDraftRowDto;

    let seenHtml = '';
    let seenUrl = '';
    const sent = await notifyPendingApprovalViaTelegram(draft, {
      configured: true,
      frontendUrl: 'https://tryartha.biz.id',
      repo: mem.repo,
      sender: {
        sendMessage: async (input) => {
          seenHtml = input.textHtml;
          seenUrl = input.buttons?.[0]?.url ?? '';
        },
      },
    });
    expect(sent).toBe(true);
    expect(seenHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(seenHtml).toContain('Ringkasan &amp; detail');
    expect(seenUrl).toBe(`https://tryartha.biz.id/approvals?draft=${draft.id}`);

    const blockedSent = await notifyPendingApprovalViaTelegram(draft, {
      configured: true,
      frontendUrl: 'https://tryartha.biz.id',
      repo: mem.repo,
      sender: {
        sendMessage: async () => {
          throw new TelegramBlockedError();
        },
      },
    });
    expect(blockedSent).toBe(false);
    expect(mem.getConn()?.needs_reconnect).toBe(true);
  });

  test('notifier omits inline URL button on localhost and appends plain URL text', async () => {
    const mem = makeMemoryRepo();
    await mem.repo.saveConnection({
      user_id: USER_ID,
      chat_id: 778,
      chat_type: 'private',
      telegram_username: 'owner',
      display_name: 'Owner',
      target_workspace_id: WS_ID,
      notify_approvals: true,
      needs_reconnect: false,
      last_error: null,
    });
    const draft = {
      id: '55555555-5555-4555-8555-555555555556',
      user_id: USER_ID,
      workspace_id: WS_ID,
      title: 'PO Lokal',
      summary: null,
    } as ActionDraftRowDto;

    let seenButtons: unknown;
    let seenHtml = '';
    const sent = await notifyPendingApprovalViaTelegram(draft, {
      configured: true,
      frontendUrl: 'http://localhost:5173',
      repo: mem.repo,
      sender: {
        sendMessage: async (input) => {
          seenHtml = input.textHtml;
          seenButtons = input.buttons;
        },
      },
    });
    expect(sent).toBe(true);
    expect(seenButtons).toBeUndefined();
    expect(seenHtml).toContain(`http://localhost:5173/approvals?draft=${draft.id}`);
  });
});
