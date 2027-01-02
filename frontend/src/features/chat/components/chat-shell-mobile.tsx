import { useCallback, useMemo } from 'react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { UseChatResult } from '@/features/chat/hooks/useChat';
import { useChatComposerFeatures } from '@/features/chat/hooks/useChatComposerFeatures';
import { useChatFileDrop } from '@/features/chat/hooks/useChatFileDrop';
import { ChatComposerMobile } from '@/features/chat/components/chat-composer-mobile';
import { ChatDock } from '@/features/chat/components/chat-dock';
import { ChatFileDropOverlay } from '@/features/chat/components/chat-file-drop-overlay';
import { ChatHeaderMobile } from '@/features/chat/components/chat-header-mobile';
import { ChatHistoryPanelMobile } from '@/features/chat/components/chat-history-panel-mobile';
import { ChatErrorAlert } from '@/features/chat/components/chat-states';
import { ChatThreadMobile } from '@/features/chat/components/chat-thread-mobile';
import { ChatWelcomeMobile } from '@/features/chat/components/chat-welcome-mobile';

export interface ChatShellMobileProps {
  readonly chat: UseChatResult;
}

export function ChatShellMobile({ chat }: ChatShellMobileProps) {
  const { conversationsState, composer } = chat;
  const { triggers, autocomplete } = useChatComposerFeatures({
    activeWorkspaceId: chat.activeWorkspaceId,
    activeConversationId: chat.activeConversationId,
  });
  const { isDraggingFiles, dragHandlers } = useChatFileDrop({
    onFiles: composer.handleFiles,
    disabled: composer.isSubmitting || chat.isCancelling,
  });

  const handleSubmitText = useCallback(
    (text: string) => {
      void composer.submitText(text);
    },
    [composer],
  );

  const handleStop = useCallback(() => {
    void chat.stopRun();
  }, [chat]);

  const retryLastPrompt = chat.retryLastPrompt;
  const handleRetryRun = useCallback(() => {
    if (retryLastPrompt !== undefined) {
      void retryLastPrompt();
    }
  }, [retryLastPrompt]);

  const showWelcome =
    chat.activeConversationId === null && chat.messages.length === 0;
  const pendingDrafts = useMemo(
    () =>
      chat.latestDrafts.filter(
        (draft) => draft.statusResolved === true && (draft.status ?? null) === 'pending_review',
      ),
    [chat.latestDrafts],
  );

  return (
    <div
      {...dragHandlers}
      className="relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-card"
    >
      <ChatFileDropOverlay visible={isDraggingFiles} />
      <div
        aria-hidden="true"
        className={cn(
          'bg-artha-welcome-wash pointer-events-none absolute inset-0 transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          showWelcome ? 'opacity-100' : 'opacity-0',
        )}
      />

      <div className="relative z-10 shrink-0">
        <ChatHeaderMobile
          activeConversation={chat.activeConversation}
          messages={chat.messages}
          runStatus={chat.runStatus}
          detailLoading={chat.detailLoading}
          isHistoryOpen={chat.isHistorySheetOpen}
          onOpenHistory={() => chat.setHistorySheetOpen(true)}
          onNewConversation={chat.startNewConversation}
          onRenameConversation={chat.renameConversation}
        />
      </div>

      {chat.invalidConversationParam ? (
        <div className="relative z-10 px-3 pt-2">
          <ChatErrorAlert
            title="Tautan tidak valid"
            message="Parameter percakapan pada URL tidak dikenali."
          />
        </div>
      ) : null}

      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          aria-hidden={!showWelcome}
          inert={!showWelcome}
          className={cn(
            'absolute inset-0 z-10 flex overflow-y-auto transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
            showWelcome
              ? 'translate-y-0 opacity-100'
              : 'pointer-events-none -translate-y-2 opacity-0',
          )}
        >
          <ChatWelcomeMobile />
        </div>

        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
            showWelcome ? 'pointer-events-none opacity-0' : 'opacity-100',
          )}
        >
          {!showWelcome ? (
            <ChatThreadMobile
              workspaceId={chat.activeWorkspaceId}
              conversationId={chat.activeConversationId}
              messages={chat.messages}
              loading={chat.detailLoading}
              error={chat.detailError}
              onRetry={chat.retryLoadConversation}
              onRetryStream={chat.retryStream}
              onRetryRun={retryLastPrompt !== undefined ? handleRetryRun : undefined}
              runStatus={chat.runStatus}
              runId={chat.activeRunId}
              wasQueued={!chat.hasRunStarted}
              traceSteps={chat.traceSteps}
              reasoningSteps={chat.reasoningSteps}
              taskPlan={chat.taskPlan}
              hitMaxSteps={chat.hitMaxSteps}
              latestDrafts={chat.latestDrafts}
              hidePendingDraftsInStream={true}
              hasAskUser={chat.activeAskUser !== null}
              runError={chat.runError}
              streamError={chat.streamError}
              onDraftDecision={chat.notifyDraftDecision}
              onRewind={chat.isStreaming ? undefined : chat.rewind.setTarget}
            />
          ) : null}
        </div>
      </div>

      <div className="relative z-10 shrink-0">
        <ChatDock
          showWelcome={showWelcome}
          workspaceId={chat.activeWorkspaceId}
          conversationId={chat.activeConversationId}
          pendingDrafts={pendingDrafts}
          activeAskUser={chat.activeAskUser}
          activeAskUserKey={chat.activeAskUserKey}
          askUserDisabled={chat.isStreaming}
          suggestionsDisabled={composer.isSubmitting || chat.isStreaming || chat.isCancelling}
          isMobile
          onSelectSuggestion={handleSubmitText}
          onAnswerAskUser={chat.answerAskUser}
          onDismissAskUser={chat.dismissAskUser}
          onSkipAskUser={chat.skipAskUser}
          onDraftDecisionComplete={chat.notifyDraftDecision}
          onDraftStatusChange={chat.updateDraftStatus}
        />
        <ChatComposerMobile
        value={composer.value}
        onValueChange={composer.setValue}
        attachments={composer.attachments}
        onAttachmentsChange={composer.setAttachments}
        onFiles={composer.handleFiles}
        triggers={triggers}
        autocomplete={autocomplete}
        duplicateWarning={composer.duplicateWarning}
        mode={chat.mode}
        onModeChange={chat.setMode}
        charCount={composer.charCount}
        isOverLimit={composer.isOverLimit}
        isSubmitting={composer.isSubmitting}
        isStreaming={chat.isStreaming}
        isCancelling={chat.isCancelling}
        submitError={composer.submitError}
        onSubmitText={handleSubmitText}
        onStop={handleStop}
      />
      </div>

      <Sheet open={chat.isHistorySheetOpen} onOpenChange={chat.setHistorySheetOpen}>
        <SheetContent side="left" showCloseButton={false} className="w-[85vw] max-w-80 gap-0 p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Riwayat percakapan</SheetTitle>
            <SheetDescription>
              Pilih percakapan sebelumnya atau mulai percakapan baru.
            </SheetDescription>
          </SheetHeader>
          <ChatHistoryPanelMobile
            conversations={conversationsState.filteredConversations}
            activeConversationId={chat.activeConversationId}
            searchQuery={conversationsState.searchQuery}
            onSearchChange={conversationsState.setSearchQuery}
            loading={conversationsState.loading}
            error={conversationsState.error}
            onRetry={() => {
              void conversationsState.refresh();
            }}
            onSelectConversation={chat.selectConversation}
            onNewConversation={chat.startNewConversation}
            onPinConversation={chat.pinConversation}
            onRenameConversation={chat.renameConversation}
            onDeleteConversation={chat.deleteConversation}
          />
        </SheetContent>
      </Sheet>
    </div>
  );
}
