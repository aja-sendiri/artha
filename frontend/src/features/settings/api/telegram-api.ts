import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';

export const telegramStatusSchema = z.object({
  configured: z.boolean(),
  bot_username: z.string().nullable(),
  connected: z.boolean(),
  chat_type: z.enum(['private', 'group', 'supergroup', 'channel']).nullable(),
  telegram_username: z.string().nullable(),
  display_name: z.string().nullable(),
  target_workspace_id: z.string().nullable(),
  notify_approvals: z.boolean(),
  needs_reconnect: z.boolean(),
  last_error: z.string().nullable(),
  connected_at: z.string().nullable(),
});

export type TelegramStatus = z.infer<typeof telegramStatusSchema>;

export function isTelegramDeepLinkUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.origin !== 'https://t.me') {
      return false;
    }
    if (!/^\/[A-Za-z0-9_]{3,64}$/.test(parsed.pathname)) {
      return false;
    }
    const startParam = parsed.searchParams.get('start');
    return startParam !== null && /^[A-Za-z0-9_-]{1,64}$/.test(startParam);
  } catch {
    return false;
  }
}

const telegramLinkUrlSchema = z.object({
  url: z.string().refine(isTelegramDeepLinkUrl),
  expires_at: z.string(),
});

export type TelegramLinkUrlResult = z.infer<typeof telegramLinkUrlSchema>;

function isTelegramStatus(value: unknown): value is TelegramStatus {
  return telegramStatusSchema.safeParse(value).success;
}

export function isTelegramLinkUrlResponse(value: unknown): value is TelegramLinkUrlResult {
  return telegramLinkUrlSchema.safeParse(value).success;
}

export async function getTelegramStatus(signal?: AbortSignal): Promise<TelegramStatus> {
  return apiRequest('/api/telegram', isTelegramStatus, {
    skipWorkspaceHeader: true,
    signal,
  });
}

export async function createTelegramLinkUrl(
  workspaceId?: string | null,
): Promise<TelegramLinkUrlResult> {
  return apiRequest('/api/telegram/link-url', isTelegramLinkUrlResponse, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace_id: workspaceId ?? null }),
    skipWorkspaceHeader: true,
  });
}

export async function updateTelegramSettings(input: {
  readonly notify_approvals?: boolean;
  readonly target_workspace_id?: string | null;
}): Promise<TelegramStatus> {
  return apiRequest('/api/telegram/settings', isTelegramStatus, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    skipWorkspaceHeader: true,
  });
}

export async function disconnectTelegram(): Promise<TelegramStatus> {
  return apiRequest('/api/telegram', isTelegramStatus, {
    method: 'DELETE',
    skipWorkspaceHeader: true,
  });
}
