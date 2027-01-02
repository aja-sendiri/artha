import type { JobQueue } from '../../jobs/job-queue.dto.js';
import type { ApprovalStatus } from '../approvals/approvals.dto.js';
import type { SkillIconName } from '../skills/skills.dto.js';
import type { AgentMode } from './chat-policies.dto.js';
import type {
  AgentRunEventRecord,
  AgentRunRecord,
  AgentRunStatus,
  ChatMessageRecord,
  ToolCallRecord,
} from './agent/agent.dto.js';

export interface ConversationRecord {
  readonly id: string;
  readonly user_id: string;
  readonly workspace_id: string;
  readonly title: string | null;
  readonly status: 'active' | 'archived';
  readonly mode?: AgentMode | undefined;
  readonly pinned_at?: string | null | undefined;
  readonly metadata: Record<string, unknown>;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface CreateConversationDto {
  readonly title: string | null;
}

export interface RenameConversationDto {
  readonly title: string;
}

export interface PinConversationDto {
  readonly pinned: boolean;
}

export interface ChatAutocompleteDto {
  readonly text: string;
  readonly conversation_id?: string | undefined;
}

export const MAX_MENTIONED_ENTITIES_PER_KIND = 5;

export type MessageDisplayPart =
  | {
      readonly type: 'text';
      readonly text: string;
    }
  | {
      readonly type: 'token';
      readonly trigger: '/' | '@' | '#';
      readonly id: string;
      readonly label: string;
      readonly icon?: SkillIconName | undefined;
      readonly kind?: 'product' | 'contact' | undefined;
      readonly file_name?: string | undefined;
      readonly mime_type?: string | null | undefined;
      readonly source_type?: 'xlsx' | 'pdf' | 'image' | 'zip' | 'chat_text' | undefined;
    };

export interface EnqueueMessageDto {
  readonly conversation_id: string;
  readonly content: string;
  readonly idempotency_key: string;
  readonly mode?: AgentMode | undefined;
  readonly context_file_ids?: readonly string[] | undefined;
  readonly skill_ids?: readonly string[] | undefined;
  readonly product_ids?: readonly string[] | undefined;
  readonly contact_ids?: readonly string[] | undefined;
  readonly parts?: readonly MessageDisplayPart[] | undefined;
}

export interface EnqueueMessageResult {
  readonly conversation_id: string;
  readonly message_id: string;
  readonly run_id: string;
  readonly status: AgentRunStatus;
  readonly mode?: AgentMode | undefined;
  readonly idempotent_replay: boolean;
}

export interface ChatDraftStatusSnapshot {
  readonly status: ApprovalStatus;
  readonly execution_error: string | null;
}

export type TaskPlanStatus = 'pending' | 'in_progress' | 'completed' | 'blocked';

export interface TaskPlanItem {
  readonly id: string;
  readonly title: string;
  readonly status: TaskPlanStatus;
  readonly note?: string | null | undefined;
}

export interface TaskPlanSnapshot {
  readonly step_number: number;
  readonly summary: string | null;
  readonly items: TaskPlanItem[];
}

export interface ConversationDetailRecord {
  readonly conversation: ConversationRecord;
  readonly messages: ChatMessageRecord[];
  readonly latestRun: AgentRunRecord | null;
  readonly latestRunToolCalls?: ToolCallRecord[] | undefined;
  readonly latestRunReasoningSteps?: RunReasoningStep[] | undefined;
  readonly latestRunTaskPlan?: TaskPlanSnapshot | null | undefined;
  readonly latestRunHitMaxSteps?: boolean | undefined;
  readonly draftStatuses?: Record<string, ChatDraftStatusSnapshot> | undefined;
}

export interface RunReasoningStep {
  readonly step_number: number;
  readonly text: string;
}

export interface RunDetailRecord {
  readonly run: AgentRunRecord;
  readonly toolCalls: ToolCallRecord[];
  readonly reasoningSteps?: RunReasoningStep[] | undefined;
  readonly taskPlan?: TaskPlanSnapshot | null | undefined;
  readonly hitMaxSteps?: boolean | undefined;
}

export interface ChatRepository {
  createConversation(
    userId: string,
    workspaceId: string,
    title: string | null,
  ): Promise<ConversationRecord>;
  listConversations(
    userId: string,
    workspaceId: string,
    limit: number,
  ): Promise<ConversationRecord[]>;
  findConversationById(
    id: string,
    userId: string,
    workspaceId: string,
  ): Promise<ConversationRecord | null>;
  renameConversation?(
    id: string,
    userId: string,
    workspaceId: string,
    title: string,
  ): Promise<ConversationRecord | null>;
  pinConversation?(
    id: string,
    userId: string,
    workspaceId: string,
    pinned: boolean,
  ): Promise<ConversationRecord | null>;
  deleteConversation?(
    id: string,
    userId: string,
    workspaceId: string,
  ): Promise<boolean>;
  rewindConversation?(
    id: string,
    messageId: string,
    userId: string,
    workspaceId: string,
  ): Promise<number>;
  listMessages(
    conversationId: string,
    userId: string,
    workspaceId: string,
    limit: number,
  ): Promise<ChatMessageRecord[]>;
  findLatestRunForConversation(
    conversationId: string,
    userId: string,
    workspaceId: string,
  ): Promise<AgentRunRecord | null>;
  findExistingRunByIdempotencyKey(
    userId: string,
    workspaceId: string,
    idempotencyKey: string,
  ): Promise<AgentRunRecord | null>;
  countRunsSince(userId: string, sinceIso: string): Promise<number>;
  enqueueMessageRunAtomic(
    userId: string,
    workspaceId: string,
    input: EnqueueMessageDto,
    jobQueue: JobQueue,
    rateLimits?: { readonly dailyLimit: number; readonly burstLimitPerMin: number },
  ): Promise<EnqueueMessageResult>;
  findRunById(
    runId: string,
    userId: string,
    workspaceId: string,
  ): Promise<AgentRunRecord | null>;
  listToolCallsForRun(
    runId: string,
    userId: string,
    workspaceId: string,
  ): Promise<ToolCallRecord[]>;
  listDraftStatusesByIds?(
    draftIds: readonly string[],
    userId: string,
    workspaceId: string,
  ): Promise<Record<string, ChatDraftStatusSnapshot>>;
  cancelRun(
    runId: string,
    userId: string,
    workspaceId: string,
  ): Promise<AgentRunRecord | null>;
  listRunEventsAfter(
    runId: string,
    userId: string,
    workspaceId: string,
    afterSeq: number,
    limit: number,
  ): Promise<AgentRunEventRecord[]>;
}
