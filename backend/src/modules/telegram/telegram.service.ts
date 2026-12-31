import { randomBytes } from 'node:crypto';
import { env, isTelegramConfigured } from '../../config/env.js';
import { AppException } from '../../exceptions/app-exception.js';
import { safeTokenEqual, sha256Hex } from '../../lib/crypto.js';
import {
  buildTelegramDeepLink,
  escapeTelegramHtml,
  isPublicTelegramButtonUrl,
  sendTelegramMessage,
} from '../../lib/telegram-api.js';
import type { ApprovalsRepository, AuditLogInputDto } from '../approvals/approvals.dto.js';
import { supabaseApprovalsRepository } from '../approvals/approvals.repository.js';
import type { WorkspaceOwnershipChecker } from '../gmail/gmail.dto.js';
import { supabaseWorkspaceOwnershipChecker } from '../gmail/gmail.repository.js';
import { ensureDefaultWorkspace } from '../workspaces/workspaces.service.js';
import type {
  TelegramConnectionDto,
  TelegramRepository,
  TelegramSender,
  UpdateTelegramSettingsDto,
} from './telegram.dto.js';
import { supabaseTelegramRepository } from './telegram.repository.js';
import type { TelegramWebhookUpdate } from './telegram.request.js';

const LINK_NONCE_TTL_MS = 10 * 60 * 1000;
const START_COMMAND_PATTERN = /^\/start(?:@[A-Za-z0-9_]+)?\s+([A-Za-z0-9_-]{16,64})$/;

type AuditRecorder = Pick<ApprovalsRepository, 'recordAuditLog'>;
type DefaultWorkspaceResolver = (userId: string) => Promise<string>;

const defaultSender: TelegramSender = {
  sendMessage: sendTelegramMessage,
};

const defaultWorkspaceResolver: DefaultWorkspaceResolver = async (userId) =>
  (await ensureDefaultWorkspace(userId)).id;

async function recordAccountAuditLog(
  audit: AuditRecorder,
  resolveDefaultWorkspaceId: DefaultWorkspaceResolver,
  entry: Omit<AuditLogInputDto, 'workspace_id'>,
): Promise<void> {
  try {
    const workspaceId = await resolveDefaultWorkspaceId(entry.user_id);
    await audit.recordAuditLog({ ...entry, workspace_id: workspaceId });
  } catch (error: unknown) {
    console.error(
      'Failed to record Telegram audit log:',
      error instanceof Error ? error.message : error,
    );
  }
}

function assertConfigured(): void {
  if (!isTelegramConfigured()) {
    throw new AppException(503, 'Integrasi bot Telegram belum dikonfigurasi di server ini.');
  }
}

export function verifyTelegramWebhookSecret(headerValue: string | undefined): void {
  if (env.telegramWebhookSecret === '') {
    throw new AppException(503, 'Webhook Telegram belum dikonfigurasi.');
  }
  if (headerValue === undefined || headerValue === '') {
    throw new AppException(401, 'Secret token webhook Telegram tidak ditemukan.');
  }
  if (!safeTokenEqual(headerValue, env.telegramWebhookSecret)) {
    throw new AppException(401, 'Secret token webhook Telegram tidak valid.');
  }
}

export async function getTelegramConnection(
  userId: string,
  repo: TelegramRepository = supabaseTelegramRepository,
): Promise<TelegramConnectionDto | null> {
  return repo.findByUserId(userId);
}

export async function createTelegramLinkUrl(
  userId: string,
  workspaceId: string | null,
  repo: TelegramRepository = supabaseTelegramRepository,
  workspaceChecker: WorkspaceOwnershipChecker = supabaseWorkspaceOwnershipChecker,
): Promise<{ readonly url: string; readonly expires_at: string }> {
  assertConfigured();
  if (workspaceId !== null) {
    const owned = await workspaceChecker.existsForOwner(workspaceId, userId);
    if (!owned) {
      throw new AppException(404, 'Workspace tidak ditemukan.');
    }
  }
  const rawToken = randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + LINK_NONCE_TTL_MS).toISOString();
  await repo.createLinkNonce({
    tokenHash: sha256Hex(rawToken),
    userId,
    workspaceId,
    expiresAt,
  });
  return {
    url: buildTelegramDeepLink(env.telegramBotUsername, rawToken),
    expires_at: expiresAt,
  };
}

export async function updateTelegramSettings(
  userId: string,
  input: UpdateTelegramSettingsDto,
  repo: TelegramRepository = supabaseTelegramRepository,
  workspaceChecker: WorkspaceOwnershipChecker = supabaseWorkspaceOwnershipChecker,
): Promise<TelegramConnectionDto> {
  const existing = await repo.findByUserId(userId);
  if (existing === null) {
    throw new AppException(404, 'Telegram belum terhubung.');
  }
  if (input.target_workspace_id !== undefined && input.target_workspace_id !== null) {
    const owned = await workspaceChecker.existsForOwner(input.target_workspace_id, userId);
    if (!owned) {
      throw new AppException(404, 'Workspace tidak ditemukan.');
    }
  }
  const updated = await repo.updateSettings(userId, input);
  if (updated === null) {
    throw new AppException(404, 'Telegram belum terhubung.');
  }
  return updated;
}

export async function disconnectTelegram(
  userId: string,
  repo: TelegramRepository = supabaseTelegramRepository,
  audit: AuditRecorder = supabaseApprovalsRepository,
  resolveDefaultWorkspaceId: DefaultWorkspaceResolver = defaultWorkspaceResolver,
): Promise<void> {
  const existing = await repo.findByUserId(userId);
  if (existing === null) {
    return;
  }
  await repo.removeByUserId(userId);
  await recordAccountAuditLog(audit, resolveDefaultWorkspaceId, {
    user_id: userId,
    entity_type: 'telegram',
    entity_id: userId,
    event: 'telegram_disconnected',
    metadata: { username: existing.telegram_username ?? existing.display_name },
  });
}

function buildDisplayName(update: NonNullable<TelegramWebhookUpdate['message']>): string | null {
  if (update.chat.title && update.chat.title.trim() !== '') {
    return update.chat.title.trim().slice(0, 120);
  }
  const fromParts = [update.from?.first_name, update.from?.last_name].filter(
    (item): item is string => typeof item === 'string' && item.trim() !== '',
  );
  if (fromParts.length > 0) {
    return fromParts.join(' ').trim().slice(0, 120);
  }
  const chatName = update.chat.first_name?.trim() ?? '';
  return chatName !== '' ? chatName.slice(0, 120) : null;
}

export async function processTelegramWebhookUpdate(
  update: TelegramWebhookUpdate,
  repo: TelegramRepository = supabaseTelegramRepository,
  sender: TelegramSender = defaultSender,
  audit: AuditRecorder = supabaseApprovalsRepository,
  resolveDefaultWorkspaceId: DefaultWorkspaceResolver = defaultWorkspaceResolver,
): Promise<{ readonly handled: string }> {
  if (update.my_chat_member !== undefined) {
    const status = update.my_chat_member.new_chat_member.status;
    if (status === 'kicked' || status === 'left') {
      await repo.markReconnectByChatId(
        update.my_chat_member.chat.id,
        'Bot Telegram dikeluarkan atau diblokir. Hubungkan ulang di Pengaturan > Integrasi.',
      );
      return { handled: 'chat_member_disconnected' };
    }
    return { handled: 'chat_member_ignored' };
  }

  const message = update.message;
  if (message === undefined) {
    return { handled: 'ignored' };
  }

  if (message.migrate_to_chat_id !== undefined) {
    await repo.migrateChatId(message.chat.id, message.migrate_to_chat_id);
    return { handled: 'chat_migrated' };
  }

  const text = message.text?.trim() ?? '';
  const match = START_COMMAND_PATTERN.exec(text);
  if (match === null || match[1] === undefined) {
    return { handled: 'ignored' };
  }

  const consumed = await repo.consumeLinkNonce(sha256Hex(match[1]));
  if (consumed === null) {
    await sender
      .sendMessage({
        chatId: message.chat.id,
        textHtml:
          'Tautan koneksi Artha sudah kedaluwarsa atau pernah dipakai. Buat tautan baru dari <b>Pengaturan &gt; Integrasi &gt; Telegram</b>.',
      })
      .catch(() => undefined);
    return { handled: 'invalid_nonce' };
  }

  const displayName = buildDisplayName(message);
  const username = message.from?.username ?? message.chat.username ?? null;
  await repo.saveConnection({
    user_id: consumed.user_id,
    chat_id: message.chat.id,
    chat_type: message.chat.type,
    telegram_username: username,
    display_name: displayName,
    target_workspace_id: consumed.workspace_id,
    notify_approvals: true,
    needs_reconnect: false,
    last_error: null,
  });

  await recordAccountAuditLog(audit, resolveDefaultWorkspaceId, {
    user_id: consumed.user_id,
    entity_type: 'telegram',
    entity_id: consumed.user_id,
    event: 'telegram_connected',
    metadata: { username: username ?? displayName, chat_type: message.chat.type },
  });

  const nameGreeting =
    displayName !== null ? `Halo ${escapeTelegramHtml(displayName)}, ` : 'Halo, ';
  const approvalsUrl = new URL('/approvals', env.frontendUrl).toString();
  const canUseButton = isPublicTelegramButtonUrl(approvalsUrl);
  const welcomeText = canUseButton
    ? `${nameGreeting}akun Telegram Anda berhasil terhubung dengan <b>Artha</b>. Notifikasi draf persetujuan baru akan dikirim ke obrolan ini.`
    : `${nameGreeting}akun Telegram Anda berhasil terhubung dengan <b>Artha</b>. Notifikasi draf persetujuan baru akan dikirim ke obrolan ini.\n${escapeTelegramHtml(approvalsUrl)}`;
  await sender
    .sendMessage({
      chatId: message.chat.id,
      textHtml: welcomeText,
      ...(canUseButton ? { buttons: [{ text: 'Buka Persetujuan', url: approvalsUrl }] } : {}),
    })
    .catch(() => undefined);

  return { handled: 'connected' };
}
