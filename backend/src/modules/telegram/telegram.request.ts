import type { Context } from 'hono';
import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import type { UpdateTelegramSettingsDto } from './telegram.dto.js';

const createLinkUrlBodySchema = z.object({
  workspace_id: z.uuid('Workspace tidak valid.').nullable().optional(),
});

const updateSettingsBodySchema = z
  .object({
    notify_approvals: z.boolean().optional(),
    target_workspace_id: z.uuid('Workspace tidak valid.').nullable().optional(),
  })
  .refine(
    (value) =>
      value.notify_approvals !== undefined || value.target_workspace_id !== undefined,
    'Minimal satu pengaturan harus diubah.',
  );

const telegramChatSchema = z.object({
  id: z.number().int(),
  type: z.enum(['private', 'group', 'supergroup', 'channel']).default('private'),
  username: z.string().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  title: z.string().optional(),
});

export const telegramWebhookUpdateSchema = z.object({
  update_id: z.number().int(),
  message: z
    .object({
      message_id: z.number().int().optional(),
      chat: telegramChatSchema,
      from: z
        .object({
          id: z.number().int(),
          username: z.string().optional(),
          first_name: z.string().optional(),
          last_name: z.string().optional(),
        })
        .optional(),
      text: z.string().optional(),
      migrate_to_chat_id: z.number().int().optional(),
    })
    .optional(),
  my_chat_member: z
    .object({
      chat: telegramChatSchema,
      new_chat_member: z.object({
        status: z.string(),
      }),
    })
    .optional(),
});

export type TelegramWebhookUpdate = z.infer<typeof telegramWebhookUpdateSchema>;

async function readJsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppException(400, 'Body permintaan harus berupa JSON valid.');
  }
}

export async function parseCreateTelegramLinkBody(c: Context): Promise<string | null> {
  const rawText = await c.req.text();
  if (rawText.trim() === '') {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    throw new AppException(400, 'Body permintaan harus berupa JSON valid.');
  }
  const parsed = createLinkUrlBodySchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppException(400, parsed.error.issues[0]?.message ?? 'Permintaan tidak valid.');
  }
  return parsed.data.workspace_id ?? null;
}

export async function parseUpdateTelegramSettingsBody(
  c: Context,
): Promise<UpdateTelegramSettingsDto> {
  const parsed = updateSettingsBodySchema.safeParse(await readJsonBody(c));
  if (!parsed.success) {
    throw new AppException(400, parsed.error.issues[0]?.message ?? 'Permintaan tidak valid.');
  }
  return parsed.data;
}

export async function parseTelegramWebhookUpdate(
  c: Context,
): Promise<TelegramWebhookUpdate | null> {
  const raw = await c.req.json().catch(() => null);
  const parsed = telegramWebhookUpdateSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
