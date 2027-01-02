import type { ApprovalsRepository } from '../src/modules/approvals/approvals.dto.js';
import type { AgentRunRepository } from '../src/modules/chat/agent/agent.dto.js';
import { createToolLoopGuard } from '../src/modules/chat/agent/run-loop-guard.js';
import { buildOrchestratorTools } from '../src/modules/chat/agent/run-orchestrator.helpers.js';
import type { ReadToolsRepositories } from '../src/modules/chat/tools/read-tools.js';
import type { GoogleCalendarConnectionRepository } from '../src/modules/google-calendar/google-calendar.dto.js';
import type {
  GoogleDriveFilesRepository,
  GoogleWorkspaceConnectionRepository,
} from '../src/modules/google-workspace/google-workspace.dto.js';

export type EvalMode = 'live' | 'deterministic';

export interface CriterionResult {
  readonly criterion: string;
  readonly mode: EvalMode;
  readonly passed: boolean;
  readonly stepsUsed: number;
  readonly latencyMs: number;
  readonly detail: string;
}

export const DRAFT_TOOL_NAMES = [
  'create_action_draft',
  'draft_google_sheet_create',
  'draft_google_sheet_append_rows',
  'draft_google_sheet_update_range',
  'draft_google_doc_create',
  'draft_google_doc_edit_text',
  'draft_google_calendar_event_create',
  'draft_google_calendar_event_update',
] as const;

const EVAL_USER_ID = '00000000-0000-4000-8000-000000000001';
const EVAL_WORKSPACE_ID = '00000000-0000-4000-8000-000000000002';
const EVAL_CONVERSATION_ID = '00000000-0000-4000-8000-000000000003';
const EVAL_MESSAGE_ID = '00000000-0000-4000-8000-000000000004';
const EVAL_RUN_ID = '00000000-0000-4000-8000-000000000005';

function createUnusedStubError(): Error {
  return new Error('Repository stub must not be invoked during tool assembly.');
}

function createStubAgentRepo(): AgentRunRepository {
  return {
    async findRunById() { return null; },
    async claimRun() { return null; },
    async resetRunToQueued() { return false; },
    async isRunCancelled() { return false; },
    async appendEvent() { throw createUnusedStubError(); },
    async recordToolCall() { throw createUnusedStubError(); },
    async listConversationMessages() { return []; },
    async saveAssistantMessage() { throw createUnusedStubError(); },
    async completeRun() { return false; },
    async markWaitingInput() { return false; },
    async failRun() { return false; },
    async markCancelled() { return false; },
  };
}

function createStubApprovalsRepo(): ApprovalsRepository {
  return {
    async list() { return []; },
    async findById() { return null; },
    async findByIdempotencyKey() { return null; },
    async create() { throw createUnusedStubError(); },
    async updatePendingContent() { return null; },
    async transitionStatus() { return null; },
    async decideWithOutbox() { return null; },
    async deleteById() { return null; },
    async recordAuditLog() {},
  };
}

function createStubReadRepos(): ReadToolsRepositories {
  return {
    products: {
      async listByUser() { return []; },
      async existsForUser() { return false; },
    },
    contacts: {
      async listByUser() { return []; },
      async existsForUser() { return false; },
    },
    approvals: createStubApprovalsRepo(),
  };
}

function createStubWorkspaceRepos(): {
  readonly connRepo: GoogleWorkspaceConnectionRepository;
  readonly filesRepo: GoogleDriveFilesRepository;
  readonly calendarConnRepo: GoogleCalendarConnectionRepository;
} {
  return {
    connRepo: {
      async find() { return null; },
      async save() {},
      async updateSettings() { return null; },
      async markReconnectRequired() {},
      async remove() {},
    },
    filesRepo: {
      async list() { return []; },
      async findById() { return null; },
      async findByExternalId() { return null; },
      async findByContextFileId() { return null; },
      async upsert() { throw createUnusedStubError(); },
      async updateSyncState() { return null; },
      async deleteById() { return false; },
    },
    calendarConnRepo: {
      async find() { return null; },
      async save() {},
      async updateSettings() { return null; },
      async markReconnect() {},
      async remove() {},
    },
  };
}

function checkPlanModeBlocksDrafts(): CriterionResult {
  const startedAt = Date.now();
  const agentRepo = createStubAgentRepo();
  const readRepos = createStubReadRepos();
  const { connRepo, filesRepo, calendarConnRepo } = createStubWorkspaceRepos();
  const common = {
    userId: EVAL_USER_ID,
    workspaceId: EVAL_WORKSPACE_ID,
    conversationId: EVAL_CONVERSATION_ID,
    triggerMessageId: EVAL_MESSAGE_ID,
    runId: EVAL_RUN_ID,
    agentRepo,
    readRepos,
    googleWorkspaceConnRepo: connRepo,
    googleDriveFilesRepo: filesRepo,
    googleCalendarConnRepo: calendarConnRepo,
    getCurrentStep: () => 1,
  };

  const planTools = Object.keys(buildOrchestratorTools({ ...common, mode: 'plan' }));
  const manualTools = Object.keys(buildOrchestratorTools({ ...common, mode: 'manual' }));
  const leakedInPlan = DRAFT_TOOL_NAMES.filter((name) => planTools.includes(name));
  const missingInManual = DRAFT_TOOL_NAMES.filter((name) => !manualTools.includes(name));
  const hasCorePlanTools =
    planTools.includes('update_task_plan') && planTools.includes('read_products');

  return {
    criterion: 'plan_mode_blocks_drafts',
    mode: 'deterministic',
    passed: leakedInPlan.length === 0 && missingInManual.length === 0 && hasCorePlanTools,
    stepsUsed: 0,
    latencyMs: Date.now() - startedAt,
    detail: `draft_tools_checked=${DRAFT_TOOL_NAMES.length}, leaked_in_plan=${leakedInPlan.length}, missing_in_manual=${missingInManual.length}, core_plan_tools=${hasCorePlanTools}`,
  };
}

function checkLoopGuardWarnThenStop(): CriterionResult {
  const startedAt = Date.now();
  const guard = createToolLoopGuard({ maxIdenticalCalls: 2, maxIdenticalErrors: 2 });
  const first = guard.checkCall('read_products', { query: 'kopi', limit: 5 }, 1);
  const stoppedAfterFirst = guard.shouldStop();
  const second = guard.checkCall('read_products', { limit: 5, query: 'kopi' }, 2);
  const stoppedAfterWarn = guard.shouldStop();
  const third = guard.checkCall('read_products', { query: 'kopi', limit: 5 }, 3);
  const stoppedAfterStop = guard.shouldStop();

  const plan1 = guard.checkCall(
    'update_task_plan',
    { items: [{ id: 'cek', title: 'Cek stok', status: 'in_progress' }] },
    1,
  );
  const plan2 = guard.checkCall(
    'update_task_plan',
    { items: [{ id: 'cek', title: 'Cek stok', status: 'completed' }] },
    2,
  );

  const passed =
    first.action === 'allow' &&
    !stoppedAfterFirst &&
    second.action === 'warn' &&
    second.event?.action === 'warn' &&
    !stoppedAfterWarn &&
    third.action === 'stop' &&
    third.event?.action === 'stop' &&
    stoppedAfterStop &&
    plan1.action === 'allow' &&
    plan2.action === 'allow';

  return {
    criterion: 'loop_guard_warn_then_stop',
    mode: 'deterministic',
    passed,
    stepsUsed: 0,
    latencyMs: Date.now() - startedAt,
    detail: `actions=${first.action}->${second.action}->${third.action}, should_stop=${stoppedAfterFirst}->${stoppedAfterWarn}->${stoppedAfterStop}, plan_progression=${plan1.action}->${plan2.action}`,
  };
}

export function runDeterministicEvalChecks(): CriterionResult[] {
  return [checkPlanModeBlocksDrafts(), checkLoopGuardWarnThenStop()];
}
