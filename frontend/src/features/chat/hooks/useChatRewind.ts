import { useCallback, useState } from 'react';
import { isEmpty, type ComposerValue } from '@mirayavandiepen/bricka';
import { toast } from 'sonner';
import { rewindConversation } from '@/features/chat/api/rewindConversation';
import type { ChatMessageResource } from '@/features/chat/types/schema';
import { undoMessagesFromId } from '@/features/chat/hooks/chat-state';
import type { UseChatComposerResult } from '@/features/chat/hooks/useChatComposer';
import type { UseChatConversationDetailResult } from '@/features/chat/hooks/useChatConversationDetail';

export interface UseChatRewindOptions {
  readonly activeWorkspaceId: string | null;
  readonly composer: UseChatComposerResult;
  readonly detail: UseChatConversationDetailResult;
  readonly resetStream: () => void;
  readonly onRewound: () => void;
}

export interface UseChatRewindResult {
  readonly target: ChatMessageResource | null;
  readonly setTarget: (message: ChatMessageResource | null) => void;
  readonly confirm: () => Promise<void>;
}

export function restoreRewoundText(content: string, current: ComposerValue): ComposerValue {
  return isEmpty(current)
    ? [{ type: 'text', text: content }]
    : [{ type: 'text', text: `${content}\n` }, ...current];
}

export function useChatRewind({
  activeWorkspaceId,
  composer,
  detail,
  resetStream,
  onRewound,
}: UseChatRewindOptions): UseChatRewindResult {
  const [target, setTarget] = useState<ChatMessageResource | null>(null);
  const { setValue, value } = composer;
  const { retryLoad, setMessages } = detail;

  const confirm = useCallback(async () => {
    if (target === null) {
      return;
    }
    setTarget(null);
    try {
      const { cancelled_draft_count: cancelled } = await rewindConversation({
        conversationId: target.conversation_id,
        messageId: target.id,
        workspaceId: activeWorkspaceId,
      });
      setMessages((prev) => undoMessagesFromId(prev, target.id).remainingMessages);
      setValue(restoreRewoundText(target.content, value));
      resetStream();
      retryLoad();
      onRewound();
      toast.success(
        cancelled === 0
          ? 'Percakapan diputar balik.'
          : `Percakapan diputar balik. ${cancelled} draf dibatalkan.`,
      );
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Percakapan gagal diputar balik.');
    }
  }, [activeWorkspaceId, onRewound, resetStream, retryLoad, setMessages, setValue, target, value]);

  return { target, setTarget, confirm };
}
