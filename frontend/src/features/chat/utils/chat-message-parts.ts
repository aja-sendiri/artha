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
  if (trigger === '/') {
    const parsed = skillTokenDataSchema.safeParse(item.data);
    const label = parsed.success ? parsed.data.slug : item.label;
    return {
      type: 'token',
      trigger: '/',
      id: (parsed.success ? parsed.data.id : item.id).slice(0, 120),
      label: label.slice(0, 255),
      ...(parsed.success ? { icon: parsed.data.icon } : {}),
    };
  }
  if (trigger === '@') {
    const parsed = attachedContextFileSchema.safeParse(item.data);
    const label = parsed.success ? parsed.data.file_name : item.label;
    return {
      type: 'token',
      trigger: '@',
      id: (parsed.success ? parsed.data.id : item.id).slice(0, 120),
      label: label.slice(0, 255),
      ...(parsed.success
        ? {
            file_name: parsed.data.file_name.slice(0, 255),
            mime_type:
              parsed.data.mime_type !== null ? parsed.data.mime_type.slice(0, 120) : null,
            source_type: parsed.data.source_type,
          }
        : {}),
    };
  }
  if (trigger === '#') {
    const parsed = entityTokenDataSchema.safeParse(item.data);
    const kind = parsed.success
      ? parsed.data.kind
      : item.type === 'contact'
        ? 'contact'
        : 'product';
    const label = parsed.success ? parsed.data.name : item.label;
    return {
      type: 'token',
      trigger: '#',
      id: (parsed.success ? parsed.data.id : item.id).slice(0, 120),
      label: label.slice(0, 255),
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
