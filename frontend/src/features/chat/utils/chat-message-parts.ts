import type { ComposerValue, TokenSegment } from '@mirayavandiepen/bricka';
import { z } from 'zod';
import { skillIconSchema } from '@/features/skills';
import { attachedContextFileSchema, contextSourceTypeSchema } from '@/features/chat/types/schema';
import { entityTokenDataSchema } from '@/features/chat/utils/chat-inventory-trigger';

const skillTokenDataSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1),
  name: z.string().min(1),
  icon: skillIconSchema,
  is_builtin: z.boolean(),
});

export const messageTextPartSchema = z.object({
  type: z.literal('text'),
  text: z.string(),
});

export const messageTokenPartSchema = z.object({
  type: z.literal('token'),
  trigger: z.enum(['/', '@', '#']),
  id: z.string().min(1).max(120),
  label: z.string().min(1).max(255),
  icon: skillIconSchema.optional(),
  kind: z.enum(['product', 'contact']).optional(),
  file_name: z.string().max(255).optional(),
  mime_type: z.string().max(120).nullable().optional(),
  source_type: contextSourceTypeSchema.optional(),
});

export const messageDisplayPartSchema = z.discriminatedUnion('type', [
  messageTextPartSchema,
  messageTokenPartSchema,
]);

export type MessageDisplayPart = z.infer<typeof messageDisplayPartSchema>;
export type MessageTokenPart = z.infer<typeof messageTokenPartSchema>;

function toTokenPart(segment: TokenSegment): MessageTokenPart | null {
  const { trigger, item } = segment;
  const parsedSkill = skillTokenDataSchema.safeParse(item.data);
  if (trigger === '/' || parsedSkill.success) {
    const label = parsedSkill.success ? parsedSkill.data.slug : item.label;
    return {
      type: 'token',
      trigger: '/',
      id: (parsedSkill.success ? parsedSkill.data.id : item.id).slice(0, 120),
      label: label.slice(0, 255),
      ...(parsedSkill.success ? { icon: parsedSkill.data.icon } : {}),
    };
  }
  const parsedEntity = entityTokenDataSchema.safeParse(item.data);
  const isEntityItem =
    parsedEntity.success ||
    item.type === 'contact' ||
    item.type === 'product' ||
    item.id.startsWith('contact:') ||
    item.id.startsWith('product:');
  if (isEntityItem) {
    const kind = parsedEntity.success
      ? parsedEntity.data.kind
      : item.type === 'contact' || item.id.startsWith('contact:')
        ? 'contact'
        : 'product';
    const label = parsedEntity.success ? parsedEntity.data.name : item.label;
    return {
      type: 'token',
      trigger: '@',
      id: (parsedEntity.success ? parsedEntity.data.id : item.id).slice(0, 120),
      label: label.slice(0, 255),
      kind,
    };
  }
  const parsedFile = attachedContextFileSchema.safeParse(item.data);
  if (trigger === '#' || parsedFile.success) {
    const label = parsedFile.success ? parsedFile.data.file_name : item.label;
    return {
      type: 'token',
      trigger: '#',
      id: (parsedFile.success ? parsedFile.data.id : item.id).slice(0, 120),
      label: label.slice(0, 255),
      ...(parsedFile.success
        ? {
            file_name: parsedFile.data.file_name.slice(0, 255),
            mime_type:
              parsedFile.data.mime_type !== null ? parsedFile.data.mime_type.slice(0, 120) : null,
            source_type: parsedFile.data.source_type,
          }
        : {}),
    };
  }
  if (trigger === '@') {
    const kind = item.type === 'contact' ? 'contact' : 'product';
    return {
      type: 'token',
      trigger: '@',
      id: item.id.slice(0, 120),
      label: item.label.slice(0, 255),
      kind,
    };
  }
  return null;
}

export function buildMessagePartsFromComposerValue(
  value: ComposerValue,
): MessageDisplayPart[] {
  const parts: MessageDisplayPart[] = [];
  for (const segment of value) {
    if (segment.type === 'text') {
      if (segment.text !== '') {
        parts.push({ type: 'text', text: segment.text });
      }
      continue;
    }
    const tokenPart = toTokenPart(segment);
    if (tokenPart !== null) {
      parts.push(tokenPart);
    }
  }

  while (parts.length > 0 && parts[0]?.type === 'text') {
    const trimmed = parts[0].text.trimStart();
    if (trimmed === '') {
      parts.shift();
    } else {
      parts[0] = { type: 'text', text: trimmed };
      break;
    }
  }
  while (parts.length > 0 && parts[parts.length - 1]?.type === 'text') {
    const last = parts[parts.length - 1];
    if (last?.type !== 'text') break;
    const trimmed = last.text.trimEnd();
    if (trimmed === '') {
      parts.pop();
    } else {
      parts[parts.length - 1] = { type: 'text', text: trimmed };
      break;
    }
  }

  return parts;
}

export function parseMessageDisplayParts(
  rawParts: readonly Record<string, unknown>[] | undefined,
): MessageDisplayPart[] | null {
  if (rawParts === undefined || rawParts.length === 0) {
    return null;
  }
  const parsedParts: MessageDisplayPart[] = [];
  let hasToken = false;
  for (const raw of rawParts) {
    const parsed = messageDisplayPartSchema.safeParse(raw);
    if (!parsed.success) {
      continue;
    }
    if (parsed.data.type === 'token') {
      hasToken = true;
    }
    parsedParts.push(parsed.data);
  }
  return hasToken ? parsedParts : null;
}
