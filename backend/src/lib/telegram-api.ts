import { z } from 'zod';
import { env } from '../config/env.js';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const TIMEOUT_MS = 15_000;
const MAX_MESSAGE_CHARS = 4096;

const telegramResponseSchema = z.object({
  ok: z.boolean(),
  description: z.string().optional(),
  error_code: z.number().optional(),
  parameters: z
    .object({
      retry_after: z.number().optional(),
    })
    .optional(),
  result: z.unknown().optional(),
});

export interface TelegramInlineUrlButton {
  readonly text: string;
  readonly url: string;
}

export interface SendTelegramMessageInput {
  readonly chatId: number | string;
  readonly textHtml: string;
  readonly buttons?: readonly TelegramInlineUrlButton[] | undefined;
  readonly botToken?: string | undefined;
}

export class TelegramBlockedError extends Error {
  public constructor(message = 'Bot Telegram diblokir atau dikeluarkan dari obrolan.') {
    super(message);
    this.name = 'TelegramBlockedError';
  }
}

export class TelegramRateLimitError extends Error {
  public readonly retryAfterSeconds: number;

  public constructor(retryAfterSeconds: number) {
    super(`Batas kirim Telegram tercapai. Coba lagi dalam ${retryAfterSeconds} detik.`);
    this.name = 'TelegramRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class TelegramApiError extends Error {
  public readonly status: number;

  public constructor(status: number, message: string) {
    super(message);
    this.name = 'TelegramApiError';
    this.status = status;
  }
}

export function escapeTelegramHtml(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function isPublicTelegramButtonUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function buildTelegramDeepLink(botUsername: string, startPayload: string): string {
  const cleanBot = botUsername.trim().replace(/^@+/, '');
  if (!/^[A-Za-z0-9_]{5,32}$/.test(cleanBot)) {
    throw new Error('Username bot Telegram tidak valid.');
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(startPayload)) {
    throw new Error('Payload deep link Telegram tidak valid.');
  }
  return `https://t.me/${cleanBot}?start=${encodeURIComponent(startPayload)}`;
}

function resolveBotToken(explicit?: string): string {
  const token = (explicit ?? env.telegramBotToken).trim();
  if (token === '') {
    throw new TelegramApiError(503, 'TELEGRAM_BOT_TOKEN belum dikonfigurasi.');
  }
  return token;
}

export async function sendTelegramMessage(
  input: SendTelegramMessageInput,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const token = resolveBotToken(input.botToken);
  const text = input.textHtml.slice(0, MAX_MESSAGE_CHARS);
  const body: Record<string, unknown> = {
    chat_id: input.chatId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
  };
  if (input.buttons !== undefined && input.buttons.length > 0) {
    const safeButtons = input.buttons
      .filter((btn) => isPublicTelegramButtonUrl(btn.url))
      .map((btn) => ({ text: btn.text, url: btn.url }));
    if (safeButtons.length > 0) {
      body.reply_markup = { inline_keyboard: [safeButtons] };
    }
  }

  const response = await fetchImpl(`${TELEGRAM_API_BASE}/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const parsed = telegramResponseSchema.safeParse(await response.json().catch(() => null));
  const status = parsed.success && parsed.data.error_code !== undefined
    ? parsed.data.error_code
    : response.status;

  if (status === 403) {
    throw new TelegramBlockedError();
  }
  if (status === 429) {
    const retryAfter = Math.max(1, Math.trunc(parsed.data?.parameters?.retry_after ?? 5));
    throw new TelegramRateLimitError(retryAfter);
  }
  if (!response.ok || (parsed.success && !parsed.data.ok)) {
    throw new TelegramApiError(status, 'Gagal mengirim pesan melalui Telegram Bot API.');
  }
}

export async function setTelegramWebhook(
  webhookUrl: string,
  secretToken: string,
  botToken?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const token = resolveBotToken(botToken);
  const response = await fetchImpl(`${TELEGRAM_API_BASE}/bot${token}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secretToken,
      allowed_updates: ['message', 'my_chat_member'],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const parsed = telegramResponseSchema.safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success || !parsed.data.ok) {
    throw new TelegramApiError(response.status, 'Gagal mendaftarkan webhook Telegram.');
  }
}
