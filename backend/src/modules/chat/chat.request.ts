import { randomUUID } from 'node:crypto';
import type { Context } from 'hono';
import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import type { ApprovalActionType } from '../approvals/approvals.dto.js';
import { approvalActionTypeSchema } from '../approvals/approvals.request.js';
import { MAX_SKILL_IDS_PER_MESSAGE, skillIconSchema } from '../skills/skills.dto.js';
import { agentModeSchema } from './chat-policies.dto.js';
import {
  MAX_MENTIONED_ENTITIES_PER_KIND,
  type ChatAutocompleteDto,
  type CreateConversationDto,
  type EnqueueMessageDto,
  type PinConversationDto,
  type RenameConversationDto,
} from './chat.dto.js';
import {
  MAX_GENERATED_TITLE_CHARS,
  sanitizeConversationTitleText,
} from './chat-title.service.js';

const MAX_CONVERSATION_TITLE_LENGTH = 200;
const MAX_MESSAGE_CONTENT_LENGTH = 4000;
const MAX_IDEMPOTENCY_KEY_LENGTH = 128;
const MAX_CONTEXT_FILE_IDS = 5;
const MAX_AFTER_SEQ = 1_000_000_000;

const uuidParamSchema = z.uuid('Identifier must be a valid UUID.');

const createConversationBodySchema = z.object({
  title: z.string().trim().max(MAX_CONVERSATION_TITLE_LENGTH).nullable().optional(),
});

const renameConversationBodySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Judul percakapan tidak boleh kosong.')
    .max(MAX_GENERATED_TITLE_CHARS, `Judul maksimal ${MAX_GENERATED_TITLE_CHARS} karakter.`),
});

const rewindConversationBodySchema = z.object({
  message_id: uuidParamSchema,
});

const pinConversationBodySchema = z.strictObject({
  pinned: z.boolean('Field "pinned" must be a boolean.'),
});

const autocompleteBodySchema = z.object({
  text: z
    .string()
    .refine((val) => val.trim().length >= 4, 'Teks pelengkapan minimal 4 karakter.')
    .max(500, 'Teks pelengkapan maksimal 500 karakter.'),
  conversation_id: z.uuid('Field "conversation_id" must be a valid UUID.').optional(),
});

const MAX_MESSAGE_PARTS = 200;
const MAX_TOKEN_PARTS = 20;

const messageDisplayPartSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text'),
    text: z.string().max(MAX_MESSAGE_CONTENT_LENGTH),
  }),
  z.object({
    type: z.literal('token'),
    trigger: z.enum(['/', '@', '#']),
    id: z.string().min(1).max(120),
    label: z.string().min(1).max(255),
    icon: skillIconSchema.optional(),
    kind: z.enum(['product', 'contact']).optional(),
    file_name: z.string().max(255).optional(),
    mime_type: z.string().max(120).nullable().optional(),
    source_type: z.enum(['xlsx', 'pdf', 'image', 'zip', 'chat_text']).optional(),
  }),
]);

const enqueueMessageBodySchema = z.object({
  conversation_id: z.uuid('Field "conversation_id" must be a valid UUID.'),
  content: z
    .string()
    .trim()
    .min(1, 'Pesan tidak boleh kosong.')
    .max(MAX_MESSAGE_CONTENT_LENGTH, `Pesan maksimal ${MAX_MESSAGE_CONTENT_LENGTH} karakter.`),
  idempotency_key: z
    .string()
    .trim()
    .min(1, 'Field "idempotency_key" cannot be empty.')
    .max(MAX_IDEMPOTENCY_KEY_LENGTH)
    .optional(),
  mode: agentModeSchema.optional(),
  context_file_ids: z
    .array(z.uuid('Setiap ID berkas konteks harus berupa UUID valid.'))
    .max(MAX_CONTEXT_FILE_IDS, `Maksimal ${MAX_CONTEXT_FILE_IDS} berkas konteks per pesan.`)
    .optional(),
  skill_ids: z
    .array(z.uuid('Setiap ID skill harus berupa UUID valid.'))
    .max(20, `Maksimal ${MAX_SKILL_IDS_PER_MESSAGE} skill per pesan.`)
    .transform((ids) => Array.from(new Set(ids)))
    .refine(
      (ids) => ids.length <= MAX_SKILL_IDS_PER_MESSAGE,
      `Maksimal ${MAX_SKILL_IDS_PER_MESSAGE} skill per pesan.`,
    )
    .optional(),
  product_ids: z
    .array(z.uuid('Setiap ID produk harus berupa UUID valid.'))
    .max(20, `Maksimal ${MAX_MENTIONED_ENTITIES_PER_KIND} produk per pesan.`)
    .transform((ids) => Array.from(new Set(ids)))
    .refine(
      (ids) => ids.length <= MAX_MENTIONED_ENTITIES_PER_KIND,
      `Maksimal ${MAX_MENTIONED_ENTITIES_PER_KIND} produk per pesan.`,
    )
    .optional(),
  contact_ids: z
    .array(z.uuid('Setiap ID kontak harus berupa UUID valid.'))
    .max(20, `Maksimal ${MAX_MENTIONED_ENTITIES_PER_KIND} kontak per pesan.`)
    .transform((ids) => Array.from(new Set(ids)))
    .refine(
      (ids) => ids.length <= MAX_MENTIONED_ENTITIES_PER_KIND,
      `Maksimal ${MAX_MENTIONED_ENTITIES_PER_KIND} kontak per pesan.`,
    )
    .optional(),
  parts: z
    .array(messageDisplayPartSchema)
    .max(MAX_MESSAGE_PARTS, `Maksimal ${MAX_MESSAGE_PARTS} segmen pesan.`)
    .refine(
      (parts) => parts.filter((part) => part.type === 'token').length <= MAX_TOKEN_PARTS,
      `Maksimal ${MAX_TOKEN_PARTS} pill per pesan.`,
    )
    .refine(
      (parts) =>
        parts.reduce(
          (sum, part) => sum + (part.type === 'text' ? part.text.length : 0),
          0,
        ) <= MAX_MESSAGE_CONTENT_LENGTH * 2,
      `Total teks segmen pesan maksimal ${MAX_MESSAGE_CONTENT_LENGTH * 2} karakter.`,
    )
    .optional(),
});

function formatValidationMessage(error: z.ZodError): string {
  const firstIssue = error.issues[0];
  return firstIssue !== undefined ? firstIssue.message : 'Validation failed.';
}

async function readJsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppException(400, 'Request body must be valid JSON.');
  }
}

function parseBoundedIntQuery(
  raw: string | undefined,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const trimmed = raw?.trim() ?? '';
  if (trimmed === '') {
    return fallback;
  }
  if (!/^\d+$/.test(trimmed)) {
    throw new AppException(400, `Query "${name}" must be an integer between ${min} and ${max}.`);
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new AppException(400, `Query "${name}" must be an integer between ${min} and ${max}.`);
  }
  return parsed;
}

function parseNonNegativeSeq(raw: string | undefined, label: string): number | null {
  if (raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  if (!/^\d+$/.test(trimmed)) {
    throw new AppException(400, `${label} must be a non-negative integer.`);
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_AFTER_SEQ) {
    throw new AppException(400, `${label} is out of allowed range.`);
  }
  return parsed;
}

export function parseConversationIdParam(c: Context): string {
  const parsed = uuidParamSchema.safeParse(c.req.param('id'));
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  return parsed.data;
}

export function parseRunIdParam(c: Context): string {
  const parsed = uuidParamSchema.safeParse(c.req.param('runId'));
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  return parsed.data;
}

export async function parseCreateConversationRequest(
  c: Context,
): Promise<CreateConversationDto> {
  const rawBody = await readJsonBody(c);
  const parsed = createConversationBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  const normalizedTitle =
    parsed.data.title === undefined || parsed.data.title === null || parsed.data.title === ''
      ? null
      : parsed.data.title;
  return { title: normalizedTitle };
}

export async function parseRenameConversationRequest(
  c: Context,
): Promise<RenameConversationDto> {
  const rawBody = await readJsonBody(c);
  const parsed = renameConversationBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  const sanitized = sanitizeConversationTitleText(parsed.data.title, MAX_GENERATED_TITLE_CHARS);
  if (sanitized === null) {
    throw new AppException(400, 'Judul percakapan tidak valid.');
  }
  return { title: sanitized };
}

export async function parsePinConversationRequest(
  c: Context,
): Promise<PinConversationDto> {
  const rawBody = await readJsonBody(c);
  const parsed = pinConversationBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  return parsed.data;
}

export async function parseRewindConversationRequest(c: Context): Promise<string> {
  const parsed = rewindConversationBodySchema.safeParse(await readJsonBody(c));
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  return parsed.data.message_id;
}

export async function parseChatAutocompleteRequest(
  c: Context,
): Promise<ChatAutocompleteDto> {
  const rawBody = await readJsonBody(c);
  const parsed = autocompleteBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  return parsed.data;
}

export function parseListConversationsLimit(c: Context): number {
  return parseBoundedIntQuery(c.req.query('limit'), 'limit', 20, 1, 50);
}

export function parseConversationMessagesLimit(c: Context): number {
  return parseBoundedIntQuery(c.req.query('limit'), 'limit', 50, 1, 100);
}

export async function parseEnqueueMessageRequest(c: Context): Promise<EnqueueMessageDto> {
  const rawBody = await readJsonBody(c);
  const parsed = enqueueMessageBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  const uniqueFileIds =
    parsed.data.context_file_ids !== undefined
      ? Array.from(new Set(parsed.data.context_file_ids))
      : undefined;

  return {
    conversation_id: parsed.data.conversation_id,
    content: parsed.data.content,
    idempotency_key: parsed.data.idempotency_key ?? randomUUID(),
    mode: parsed.data.mode,
    context_file_ids: uniqueFileIds,
    skill_ids: parsed.data.skill_ids,
    product_ids: parsed.data.product_ids,
    contact_ids: parsed.data.contact_ids,
    parts: parsed.data.parts,
  };
}

export function parseActionTypeParam(c: Context): ApprovalActionType {
  const parsed = approvalActionTypeSchema.safeParse(c.req.param('actionType'));
  if (!parsed.success) {
    throw new AppException(400, 'Jenis aksi tidak valid.');
  }
  return parsed.data;
}

export function parseAfterSeq(c: Context): number {
  const fromHeader = parseNonNegativeSeq(c.req.header('Last-Event-ID'), 'Last-Event-ID');
  const fromQuery = parseNonNegativeSeq(c.req.query('afterSeq'), 'Query "afterSeq"');
  if (fromHeader === null && fromQuery === null) {
    return 0;
  }
  return Math.max(fromHeader ?? 0, fromQuery ?? 0);
}
