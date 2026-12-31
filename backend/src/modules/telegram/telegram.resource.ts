import { env, isTelegramConfigured } from '../../config/env.js';
import type { TelegramChatType, TelegramConnectionDto } from './telegram.dto.js';

export interface TelegramStatusResource {
  readonly configured: boolean;
  readonly bot_username: string | null;
  readonly connected: boolean;
  readonly chat_type: TelegramChatType | null;
  readonly telegram_username: string | null;
  readonly display_name: string | null;
  readonly target_workspace_id: string | null;
  readonly notify_approvals: boolean;
  readonly needs_reconnect: boolean;
  readonly last_error: string | null;
  readonly connected_at: string | null;
}

export function toTelegramStatusResource(
  connection: TelegramConnectionDto | null,
): TelegramStatusResource {
  return {
    configured: isTelegramConfigured(),
    bot_username: env.telegramBotUsername !== '' ? env.telegramBotUsername : null,
    connected: connection !== null,
    chat_type: connection?.chat_type ?? null,
    telegram_username: connection?.telegram_username ?? null,
    display_name: connection?.display_name ?? null,
    target_workspace_id: connection?.target_workspace_id ?? null,
    notify_approvals: connection?.notify_approvals ?? true,
    needs_reconnect: connection?.needs_reconnect ?? false,
    last_error: connection?.last_error ?? null,
    connected_at: connection?.connected_at ?? null,
  };
}
