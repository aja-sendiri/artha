import type {
  AgentMode,
  AgentRunStatus,
  AskUserPayload,
  ChatDraftSummary,
  ChatMessageResource,
  ChatTraceStep,
  ConversationResource,
  RunReasoningStep,
  TaskPlanSnapshot,
} from '@/features/chat/types/schema';
import type { UseChatComposerResult } from '@/features/chat/hooks/useChatComposer';
import type { UseChatConversationsResult } from '@/features/chat/hooks/useChatConversations';
import type { UseChatRewindResult } from '@/features/chat/hooks/useChatRewind';

export interface UseChatOptions {
  readonly userId?: string | null;
  readonly activeWorkspaceId: string | null;
  readonly onDraftCreated?: () => void;
}

export interface UseChatResult {
  readonly activeWorkspaceId: string | null;
  readonly conversationsState: UseChatConversationsResult;
  readonly activeConversation: ConversationResource | null;
  readonly activeConversationId: string | null;
  readonly messages: readonly ChatMessageResource[];
  readonly detailLoading: boolean;
  readonly detailError: string | null;
  readonly invalidConversationParam: boolean;
  readonly mode: AgentMode;
  readonly setMode: (next: AgentMode) => void;
  readonly runStatus: AgentRunStatus | null;
  readonly activeRunId: string | null;
  readonly hasRunStarted: boolean;
  readonly traceSteps: readonly ChatTraceStep[];
  readonly reasoningSteps: readonly RunReasoningStep[];
  readonly taskPlan: TaskPlanSnapshot | null;
  readonly hitMaxSteps: boolean;
  readonly streamingText: string;
  readonly latestDrafts: readonly ChatDraftSummary[];
  readonly activeAskUser: AskUserPayload | null;
  readonly activeAskUserKey?: string | null;
  readonly isStreaming: boolean;
  readonly isCancelling: boolean;
  readonly runError: string | null;
  readonly streamError: string | null;
  readonly composer: UseChatComposerResult;
  readonly isRailOpen: boolean;
  readonly toggleRail: () => void;
  readonly isHistorySheetOpen: boolean;
  readonly setHistorySheetOpen: (open: boolean) => void;
  readonly selectConversation: (conversationId: string) => void;
  readonly startNewConversation: () => void;
  readonly renameConversation: (conversationId: string, title: string) => Promise<void>;
  readonly pinConversation: (conversationId: string, pinned: boolean) => Promise<void>;
  readonly deleteConversation: (conversationId: string) => Promise<void>;
  readonly updateDraftStatus: (
    draftId: string,
    nextStatus: string,
    executionError?: string | null,
  ) => void;
  readonly answerAskUser: (answer: string) => Promise<void>;
  readonly dismissAskUser?: () => Promise<void>;
  readonly skipAskUser?: () => Promise<void>;
  readonly retryLoadConversation: () => void;
  readonly retryStream: () => void;
  readonly retryLastPrompt?: () => Promise<void>;
  readonly stopRun: () => Promise<void>;
  readonly notifyDraftDecision: () => void;
  readonly rewind: UseChatRewindResult;
}
