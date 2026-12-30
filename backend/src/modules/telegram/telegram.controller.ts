import type { Context } from 'hono';
import { successResponse } from '../../helpers/response.js';
import type { AuthVariables } from '../../middleware/auth.js';
import {
  parseCreateTelegramLinkBody,
  parseTelegramWebhookUpdate,
  parseUpdateTelegramSettingsBody,
} from './telegram.request.js';
import { toTelegramStatusResource } from './telegram.resource.js';
import {
  createTelegramLinkUrl,
  disconnectTelegram,
  getTelegramConnection,
  processTelegramWebhookUpdate,
  updateTelegramSettings,
  verifyTelegramWebhookSecret,
} from './telegram.service.js';

type AppContext = Context<{ Variables: AuthVariables }>;

export async function handleGetTelegramStatus(c: AppContext) {
  const connection = await getTelegramConnection(c.get('user').id);
  return successResponse(
    c,
    toTelegramStatusResource(connection),
    'Status Telegram berhasil dimuat.',
  );
}

export async function handleCreateTelegramLinkUrl(c: AppContext) {
  const workspaceId = await parseCreateTelegramLinkBody(c);
  const link = await createTelegramLinkUrl(c.get('user').id, workspaceId);
  return successResponse(c, link, 'Tautan bot Telegram berhasil dibuat.');
}

export async function handleUpdateTelegramSettings(c: AppContext) {
  const body = await parseUpdateTelegramSettingsBody(c);
  const connection = await updateTelegramSettings(c.get('user').id, body);
  return successResponse(
    c,
    toTelegramStatusResource(connection),
    'Pengaturan Telegram berhasil diperbarui.',
  );
}

export async function handleDisconnectTelegram(c: AppContext) {
  await disconnectTelegram(c.get('user').id);
  return successResponse(c, toTelegramStatusResource(null), 'Koneksi Telegram diputuskan.');
}

export async function handleTelegramWebhook(c: Context) {
  verifyTelegramWebhookSecret(c.req.header('X-Telegram-Bot-Api-Secret-Token'));
  const update = await parseTelegramWebhookUpdate(c);
  if (update === null) {
    return c.json({ ok: true, handled: 'ignored' });
  }
  const result = await processTelegramWebhookUpdate(update);
  return c.json({ ok: true, handled: result.handled });
}
