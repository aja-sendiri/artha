import { cn } from '@/lib/utils';
import { ChatAskUserCard } from '@/features/chat/components/chat-ask-user-card';
import { ChatPendingDraftDock } from '@/features/chat/components/chat-draft-dock';
import { ChatSuggestions } from '@/features/chat/components/chat-suggestions';
import type { AskUserPayload, ChatDraftSummary } from '@/features/chat/types/schema';

export interface ChatDockProps {
  readonly showWelcome: boolean;
  readonly workspaceId: string | null;
  readonly conversationId: string | null;
  readonly pendingDrafts: readonly ChatDraftSummary[];
  readonly activeAskUser: AskUserPayload | null;
  readonly activeAskUserKey?: string | null;
  readonly askUserDisabled?: boolean;
  readonly suggestionsDisabled?: boolean;
  readonly isMobile?: boolean;
  readonly onSelectSuggestion: (prompt: string) => void;
  readonly onAnswerAskUser: (answer: string) => Promise<void>;
  readonly onDismissAskUser?: () => Promise<void>;
  readonly onSkipAskUser?: () => Promise<void>;
  readonly onDraftDecisionComplete: () => void;
  readonly onDraftStatusChange: (draftId: string, nextStatus: string) => void;
}

export function ChatDock({
  showWelcome,
  workspaceId,
  conversationId,
  pendingDrafts,
  activeAskUser,
  activeAskUserKey,
  askUserDisabled = false,
  suggestionsDisabled = false,
  isMobile = false,
  onSelectSuggestion,
  onAnswerAskUser,
  onDismissAskUser,
  onSkipAskUser,
  onDraftDecisionComplete,
  onDraftStatusChange,
}: ChatDockProps) {
  if (showWelcome) {
    return (
      <div className={cn('pointer-events-none mb-2', isMobile ? 'px-3' : 'px-4')}>
        <div className={cn('pointer-events-auto w-full', !isMobile && 'mx-auto max-w-3xl')}>
          <ChatSuggestions onSelect={onSelectSuggestion} disabled={suggestionsDisabled} />
        </div>
      </div>
    );
  }

  if (activeAskUser === null && pendingDrafts.length === 0) {
    return null;
  }

  return (
    <div className={cn('pointer-events-none', isMobile ? 'px-3 pt-1 pb-1.5' : 'px-4 pb-1.5')}>
      <div
        className={cn(
          'pointer-events-auto flex w-full flex-col gap-2 overflow-y-auto overscroll-contain rounded-xl transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          isMobile ? 'max-h-[55dvh]' : 'mx-auto max-h-[45dvh] max-w-3xl',
        )}
      >
        {activeAskUser !== null ? (
          <ChatAskUserCard
            askUser={activeAskUser}
            askUserKey={activeAskUserKey}
            disabled={askUserDisabled}
            onAnswer={onAnswerAskUser}
            onDismiss={onDismissAskUser}
            onSkip={onSkipAskUser}
          />
        ) : null}
        {pendingDrafts.length > 0 ? (
          <ChatPendingDraftDock
            key={conversationId ?? 'dock'}
            drafts={pendingDrafts}
            workspaceId={workspaceId}
            onDecisionComplete={onDraftDecisionComplete}
            onDraftStatusChange={onDraftStatusChange}
          />
        ) : null}
      </div>
    </div>
  );
}
