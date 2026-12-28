import { isEmpty, type ComposerValue } from '@mirayavandiepen/bricka';
import { z } from 'zod';
import { normalizeUuidParam } from '@/lib/url-state';

const LAST_CONVERSATION_STORAGE_PREFIX = 'artha-last-conversation:';
const COMPOSER_TEXT_STORAGE_PREFIX = 'artha-chat-text:';

const composerValueSchema = z.array(
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('text'), text: z.string() }),
    z.object({
      type: z.literal('token'),
      trigger: z.string().optional(),
      item: z.object({
        id: z.string(),
        label: z.string(),
        type: z.string().optional(),
        description: z.string().optional(),
        text: z.string().optional(),
        data: z.unknown().optional(),
      }),
    }),
  ]),
);

export function buildComposerTextStorageKey(
  userId: string | null,
  workspaceId: string | null,
): string | null {
  return userId === null || workspaceId === null
    ? null
    : `${COMPOSER_TEXT_STORAGE_PREFIX}${userId}:${workspaceId}`;
}

export function readComposerText(key: string | null): ComposerValue {
  if (typeof window === 'undefined' || key === null) {
    return [];
  }
  try {
    const parsed = composerValueSchema.safeParse(
      JSON.parse(window.localStorage.getItem(key) ?? '[]'),
    );
    return parsed.success ? (parsed.data as ComposerValue) : [];
  } catch {
    return [];
  }
}

export function writeComposerText(key: string | null, value: ComposerValue): void {
  if (typeof window === 'undefined' || key === null) {
    return;
  }
  try {
    if (isEmpty(value)) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(composerValueSchema.parse(value)));
  } catch {
    void 0;
  }
}

export function buildLastConversationStorageKey(
  userId: string,
  workspaceId: string,
): string {
  return `${LAST_CONVERSATION_STORAGE_PREFIX}${userId}:${workspaceId}`;
}

export function readCachedLastConversation(
  userId: string | null,
  workspaceId: string | null,
): string | null {
  if (typeof window === 'undefined' || userId === null || workspaceId === null) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(
      buildLastConversationStorageKey(userId, workspaceId),
    );
    return normalizeUuidParam(raw);
  } catch {
    return null;
  }
}

export function writeCachedLastConversation(
  userId: string | null,
  workspaceId: string | null,
  conversationId: string | null,
): void {
  if (typeof window === 'undefined' || userId === null || workspaceId === null) {
    return;
  }
  const key = buildLastConversationStorageKey(userId, workspaceId);
  try {
    if (conversationId === null) {
      window.localStorage.removeItem(key);
      return;
    }
    const normalized = normalizeUuidParam(conversationId);
    if (normalized === null) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, normalized);
  } catch {
    void 0;
  }
}
