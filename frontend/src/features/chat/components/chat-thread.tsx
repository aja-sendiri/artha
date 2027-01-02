import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller';
import {
  isActiveRunStatus,
  isWaitingInputStatus,
  type AgentRunStatus,
  type ChatDraftSummary,
  type ChatMessageResource,
  type ChatTraceStep,
  type RunReasoningStep,
  type TaskPlanSnapshot,
} from '@/features/chat/types/schema';
import { ChatDraftCard } from '@/features/chat/components/chat-draft-card';
import { ChatDraftStatusLine } from '@/features/chat/components/chat-draft-status-line';
import { ChatMessageItem } from '@/features/chat/components/chat-message-item';
import { ChatErrorAlert, ChatLoadingSpinner } from '@/features/chat/components/chat-states';
import { ChatCancelledDivider, ChatTracePanel } from '@/features/chat/components/chat-trace-panel';

export interface ChatThreadProps {
  readonly workspaceId: string | null;
  readonly conversationId?: string | null;
  readonly messages: readonly ChatMessageResource[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
  readonly onRetryStream: () => void;
  readonly onRetryRun?: () => void;
  readonly runStatus: AgentRunStatus | null;
  readonly runId?: string | null;
  readonly wasQueued?: boolean;
  readonly traceSteps: readonly ChatTraceStep[];
  readonly reasoningSteps?: readonly RunReasoningStep[];
  readonly taskPlan?: TaskPlanSnapshot | null;
  readonly hitMaxSteps?: boolean;
  readonly latestDrafts: readonly ChatDraftSummary[];
  readonly hidePendingDraftsInStream?: boolean;
  readonly hasAskUser?: boolean;
  readonly runError?: string | null;
  readonly streamError: string | null;
  readonly onDraftDecision: () => void;
  readonly onRewind?: (message: ChatMessageResource) => void;
}

function StreamDraftsList({
  drafts,
  workspaceId,
  hidePendingDraftsInStream,
  onDraftDecision,
}: {
  readonly drafts: readonly ChatDraftSummary[];
  readonly workspaceId: string | null;
  readonly hidePendingDraftsInStream: boolean;
  readonly onDraftDecision: () => void;
}) {
  if (!hidePendingDraftsInStream) {
    return (
      <div className="flex flex-col gap-2">
        {drafts.map((draft) => (
          <ChatDraftCard
            key={draft.draftId}
            draft={draft}
            workspaceId={workspaceId}
            onDecisionComplete={onDraftDecision}
          />
        ))}
      </div>
    );
  }
  const streamDrafts = drafts.filter(
    (draft) => draft.statusResolved === false || draft.status !== 'pending_review',
  );
  if (streamDrafts.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5">
      {streamDrafts.map((draft) => (
        <ChatDraftStatusLine key={draft.draftId} draft={draft} />
      ))}
    </div>
  );
}

function findLastAssistantIndex(messages: readonly ChatMessageResource[]): number {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === 'assistant') {
      return index;
    }
  }
  return -1;
}

export function ChatThread({
  workspaceId,
  conversationId = null,
  messages,
  loading,
  error,
  onRetry,
  onRetryStream,
  onRetryRun,
  runStatus,
  runId = null,
  wasQueued = false,
  traceSteps,
  reasoningSteps = [],
  taskPlan = null,
  hitMaxSteps = false,
  latestDrafts,
  hidePendingDraftsInStream = false,
  runError = null,
  streamError,
  onDraftDecision,
  onRewind,
}: ChatThreadProps) {
  if (loading && messages.length === 0) {
    return <ChatLoadingSpinner label="Memuat percakapan" />;
  }

  if (error !== null && messages.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-1 items-center px-4 py-8">
        <ChatErrorAlert
          title="Percakapan gagal dimuat"
          message={error}
          onRetry={onRetry}
        />
      </div>
    );
  }

  const isRunning = isActiveRunStatus(runStatus);
  const isWaitingInput = isWaitingInputStatus(runStatus);
  const isCancelled = runStatus === 'cancelled';
  const isFailed = runStatus === 'failed';
  const lastAssistantIndex = findLastAssistantIndex(messages);
  const isLastMessageAssistant = messages[messages.length - 1]?.role === 'assistant';
  const hasTraceContent =
    traceSteps.length > 0 ||
    reasoningSteps.length > 0 ||
    (taskPlan !== null && taskPlan.items.length > 0) ||
    hitMaxSteps;
  const showTraceAtBottom =
    isRunning ||
    (isFailed && !isLastMessageAssistant) ||
    (isCancelled && !isLastMessageAssistant) ||
    (isWaitingInput && !isLastMessageAssistant) ||
    (lastAssistantIndex === -1 && hasTraceContent);
  const hasTraceForLatestAssistant =
    !isRunning &&
    !showTraceAtBottom &&
    lastAssistantIndex !== -1 &&
    (hasTraceContent || isWaitingInput || isCancelled || isFailed);

  const showRunFailedAlert = isFailed && !isRunning;
  const showStreamErrorAlert = streamError !== null && !isFailed;
  const runErrorMessage =
    runError !== null && runError.trim() !== ''
      ? runError.trim()
      : 'Terjadi kendala saat memproses permintaan. Silakan coba lagi.';

  return (
    <MessageScrollerProvider>
      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport className="px-4 pt-6 pb-0">
          <MessageScrollerContent
            key={conversationId ?? 'thread'}
            className="chat-message-fade-in mx-auto w-full max-w-3xl gap-6"
            style={{ paddingBottom: 'calc(var(--chat-dock-height, 120px) + 24px)' }}
          >
            {messages.map((message, index) => {
              const isLatestAssistant =
                hasTraceForLatestAssistant && index === lastAssistantIndex;

              return (
                <MessageScrollerItem
                  key={message.id}
                  data-turn-id={message.role === 'user' ? message.id : undefined}
                  scrollAnchor={message.role === 'user'}
                  className="flex flex-col gap-3"
                >
                  {isLatestAssistant ? (
                    <ChatTracePanel
                      runStatus={runStatus}
                      runId={runId}
                      steps={traceSteps}
                      reasoningSteps={reasoningSteps}
                      taskPlan={taskPlan}
                      hitMaxSteps={hitMaxSteps}
                      wasQueued={wasQueued}
                    />
                  ) : null}
                  <ChatMessageItem message={message} onRewind={onRewind} />
                  {isLatestAssistant && latestDrafts.length > 0 ? (
                    <StreamDraftsList
                      drafts={latestDrafts}
                      workspaceId={workspaceId}
                      hidePendingDraftsInStream={hidePendingDraftsInStream}
                      onDraftDecision={onDraftDecision}
                    />
                  ) : null}
                </MessageScrollerItem>
              );
            })}

            {showTraceAtBottom ? (
              <MessageScrollerItem className="chat-message-fade-in flex flex-col gap-3">
                <ChatTracePanel
                  runStatus={runStatus}
                  runId={runId}
                  steps={traceSteps}
                  reasoningSteps={reasoningSteps}
                  taskPlan={taskPlan}
                  hitMaxSteps={hitMaxSteps}
                  wasQueued={wasQueued}
                />
                {latestDrafts.length > 0 ? (
                  <StreamDraftsList
                    drafts={latestDrafts}
                    workspaceId={workspaceId}
                    hidePendingDraftsInStream={hidePendingDraftsInStream}
                    onDraftDecision={onDraftDecision}
                  />
                ) : null}
              </MessageScrollerItem>
            ) : null}

            {isCancelled ? (
              <MessageScrollerItem>
                <ChatCancelledDivider />
              </MessageScrollerItem>
            ) : null}

            {showRunFailedAlert ? (
              <MessageScrollerItem className="chat-message-fade-in">
                <ChatErrorAlert
                  title="Respons agen gagal"
                  message={runErrorMessage}
                  onRetry={onRetryRun}
                />
              </MessageScrollerItem>
            ) : null}

            {showStreamErrorAlert ? (
              <MessageScrollerItem className="chat-message-fade-in">
                <ChatErrorAlert
                  title="Koneksi pembaruan terganggu"
                  message={streamError}
                  onRetry={onRetryStream}
                />
              </MessageScrollerItem>
            ) : null}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton
          direction="end"
          aria-label="Lompat ke pesan terbaru"
          className="start-auto inset-s-auto end-4 z-30 size-9 translate-x-0 rounded-full shadow-md data-[direction=end]:bottom-[calc(var(--chat-dock-height,120px)+12px)] @[56rem]:data-[direction=end]:bottom-4"
        />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
