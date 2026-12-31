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

function isPrivateOrLoopbackHost(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    /^fc[0-9a-f]{2}:/.test(host) ||
    /^fd[0-9a-f]{2}:/.test(host) ||
    /^fe[89ab][0-9a-f]:/.test(host)
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4 !== null) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

export function isPublicTelegramButtonUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    return !isPrivateOrLoopbackHost(parsed.hostname);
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

function safeTruncateTelegramHtml(raw: string, maxChars: number): string {
  if (raw.length <= maxChars) {
    return raw;
  }
  let sliced = raw.slice(0, maxChars);
  const lastOpenTag = sliced.lastIndexOf('<');
  const lastCloseTag = sliced.lastIndexOf('>');
  if (lastOpenTag > lastCloseTag) {
    sliced = sliced.slice(0, lastOpenTag);
  }
  const lastAmp = sliced.lastIndexOf('&');
  const lastSemi = sliced.lastIndexOf(';');
  if (lastAmp > lastSemi && sliced.length - lastAmp <= 10) {
    sliced = sliced.slice(0, lastAmp);
  }
  return sliced;
}

export async function sendTelegramMessage(
  input: SendTelegramMessageInput,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const token = resolveBotToken(input.botToken);
  const text = safeTruncateTelegramHtml(input.textHtml, MAX_MESSAGE_CHARS);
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
