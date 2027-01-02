import type { ToolSet } from 'ai';
import { z } from 'zod';
import type { JobQueue } from '../../../jobs/job-queue.dto.js';
import type { ActionPolicyRepository, AgentMode } from '../chat-policies.dto.js';
import type { SkillPromptEntry, SkillsRepository } from '../../skills/skills.dto.js';
import { createAskUserTool, type AskUserPayload } from '../tools/ask-user.tool.js';
import { createActionDraftTool } from '../tools/draft-tool.js';
import type { FileContextRepository } from '../tools/file-context.dto.js';
import { createReadFileContextTool } from '../tools/file-context.tool.js';
import { createGmailTools, type GmailLiveReadClient } from '../tools/gmail-tools.js';
import { createGoogleCalendarDraftTools } from '../tools/google-calendar-draft-tools.js';
import { createGoogleCalendarReadTools } from '../tools/google-calendar-tools.js';
import { supabaseGoogleCalendarConnectionRepository } from '../../google-calendar/google-calendar.repository.js';
import type { GoogleCalendarConnectionRepository } from '../../google-calendar/google-calendar.dto.js';
import { createGoogleWorkspaceDraftTools } from '../tools/google-workspace-draft-tools.js';
import { createGoogleWorkspaceReadTools } from '../tools/google-workspace-tools.js';
import {
  supabaseGoogleDriveFilesRepository,
  supabaseGoogleWorkspaceConnectionRepository,
} from '../../google-workspace/google-workspace.repository.js';
import type {
  GoogleDriveFilesRepository,
  GoogleFileSyncQueue,
  GoogleWorkspaceConnectionRepository,
} from '../../google-workspace/google-workspace.dto.js';
import type { GmailRepository } from '../../gmail/gmail.dto.js';
import { supabaseGmailRepository } from '../../gmail/gmail.repository.js';
import {
  createReadTools,
  type ReadToolsRepositories,
} from '../tools/read-tools.js';
import { createUpdateTaskPlanTool, type TaskPlanSnapshot } from '../tools/task-plan.tool.js';
import type { AgentRunRepository } from './agent.dto.js';
import {
  wrapToolWithLoopGuard,
  type LoopDetectionEvent,
  type ToolLoopGuard,
} from './run-loop-guard.js';
import { DEFAULT_REASONING_MAX_CHARS, sanitizeReasoningText } from './run-reasoning.helper.js';
import { wrapToolForObservability } from './run-tool-observer.js';

export { sanitizeReasoningText };

export const DEFAULT_MAX_STEPS = 8;
const MIN_MAX_STEPS = 1;
const MAX_MAX_STEPS = 12;

export const agentRunJobPayloadSchema = z.object({
  run_id: z.uuid(),
  conversation_id: z.uuid(),
  user_id: z.uuid(),
  workspace_id: z.uuid(),
  trigger_message_id: z.uuid(),
});

export function clampMaxSteps(value: number | undefined): number {
  const candidate = value ?? DEFAULT_MAX_STEPS;
  if (!Number.isFinite(candidate)) {
    return DEFAULT_MAX_STEPS;
  }
  return Math.min(Math.max(MIN_MAX_STEPS, Math.trunc(candidate)), MAX_MAX_STEPS);
}

export interface GmailToolsInput {
  readonly gmailRepo?: GmailRepository | undefined;
  readonly client?: GmailLiveReadClient | undefined;
  readonly decryptToken?: ((encrypted: string) => string) | undefined;
}

export function resolveDefaultGmailTools(override?: GmailToolsInput): GmailToolsInput {
  return {
    gmailRepo: override?.gmailRepo ?? supabaseGmailRepository,
    client: override?.client,
    decryptToken: override?.decryptToken,
  };
}

export interface BuildOrchestratorToolsInput {
  readonly userId: string;
  readonly workspaceId: string;
  readonly conversationId: string;
  readonly triggerMessageId: string;
  readonly runId: string;
  readonly mode?: AgentMode | undefined;
  readonly agentRepo: AgentRunRepository;
  readonly readRepos: ReadToolsRepositories;
  readonly fileRepo?: FileContextRepository | undefined;
  readonly gmailRepo?: GmailRepository | undefined;
  readonly gmailClient?: GmailLiveReadClient | undefined;
  readonly gmailDecryptToken?: ((encrypted: string) => string) | undefined;
  readonly googleWorkspaceConnRepo?: GoogleWorkspaceConnectionRepository | undefined;
  readonly googleDriveFilesRepo?: GoogleDriveFilesRepository | undefined;
  readonly googleFileSyncQueue?: GoogleFileSyncQueue | undefined;
  readonly googleCalendarConnRepo?: GoogleCalendarConnectionRepository | undefined;
  readonly policyRepo?: Pick<ActionPolicyRepository, 'isActionAllowed'> | undefined;
  readonly jobQueue?: JobQueue | undefined;
  readonly onAskUserRequested?: ((payload: AskUserPayload) => void) | undefined;
  readonly onPlanUpdated?: ((snapshot: TaskPlanSnapshot) => void | Promise<void>) | undefined;
  readonly loopGuard?: ToolLoopGuard | undefined;
  readonly onLoopDetected?: ((event: LoopDetectionEvent) => void | Promise<void>) | undefined;
  readonly getCurrentStep: () => number;
}

export function buildOrchestratorTools(input: BuildOrchestratorToolsInput): ToolSet {
  const runMode: AgentMode = input.mode ?? 'manual';
  const readTools = createReadTools(input.userId, input.workspaceId, input.readRepos);
  const askUserTool = createAskUserTool({ onAskUserRequested: input.onAskUserRequested });
  const taskPlanTool = createUpdateTaskPlanTool({
    getCurrentStep: input.getCurrentStep,
    onPlanUpdated: input.onPlanUpdated,
  });

  const observableContext = {
    runId: input.runId,
    userId: input.userId,
    workspaceId: input.workspaceId,
    agentRepo: input.agentRepo,
    getCurrentStep: input.getCurrentStep,
  };

  const registerTool = (name: string, toolDef: ToolSet[string]): ToolSet[string] => {
    const observed = wrapToolForObservability(name, toolDef, observableContext);
    if (input.loopGuard === undefined) {
      return observed;
    }
    return wrapToolWithLoopGuard(
      name,
      observed,
      input.loopGuard,
      input.getCurrentStep,
      input.onLoopDetected,
    );
  };

  const tools: ToolSet = {
    read_products: registerTool('read_products', readTools.read_products),
    read_contacts: registerTool('read_contacts', readTools.read_contacts),
    read_approvals_history: registerTool('read_approvals_history', readTools.read_approvals_history),
    ask_user: registerTool('ask_user', askUserTool),
    update_task_plan: registerTool('update_task_plan', taskPlanTool),
  };

  if (runMode !== 'plan') {
    const draftTool = createActionDraftTool({
      userId: input.userId,
      workspaceId: input.workspaceId,
      sessionId: input.conversationId,
      messageId: input.triggerMessageId,
      runId: input.runId,
      mode: runMode,
      approvalsRepo: input.readRepos.approvals,
      contactsRepo: input.readRepos.contacts,
      productsRepo: input.readRepos.products,
      policyRepo: input.policyRepo,
      jobQueue: input.jobQueue,
    });
    tools.create_action_draft = registerTool('create_action_draft', draftTool);
  }

  if (input.fileRepo !== undefined) {
    const fileTool = createReadFileContextTool({
      userId: input.userId,
      workspaceId: input.workspaceId,
      conversationId: input.conversationId,
      fileRepo: input.fileRepo,
    });
    tools.read_file_context = registerTool('read_file_context', fileTool);
  }

  if (input.gmailRepo !== undefined) {
    const gmailTools = createGmailTools({
      userId: input.userId,
      gmailRepo: input.gmailRepo,
      client: input.gmailClient,
      decryptToken: input.gmailDecryptToken,
    });
    tools.list_gmail_messages = registerTool('list_gmail_messages', gmailTools.list_gmail_messages);
    tools.read_gmail_message = registerTool('read_gmail_message', gmailTools.read_gmail_message);
  }

  const workspaceConnRepo =
    input.googleWorkspaceConnRepo ?? supabaseGoogleWorkspaceConnectionRepository;
  const workspaceFilesRepo =
    input.googleDriveFilesRepo ?? supabaseGoogleDriveFilesRepository;
  const enqueueSync = input.jobQueue?.enqueueSyncGoogleFile?.bind(input.jobQueue);
  const workspaceSyncQueue: GoogleFileSyncQueue | undefined =
    input.googleFileSyncQueue ??
    (enqueueSync !== undefined ? { enqueueSyncGoogleFile: enqueueSync } : undefined);

  const gwReadTools = createGoogleWorkspaceReadTools({
    userId: input.userId,
    workspaceId: input.workspaceId,
    connRepo: workspaceConnRepo,
    filesRepo: workspaceFilesRepo,
    syncQueue: workspaceSyncQueue,
  });
  tools.list_linked_google_files = registerTool('list_linked_google_files', gwReadTools.list_linked_google_files);
  tools.read_google_sheet = registerTool('read_google_sheet', gwReadTools.read_google_sheet);
  tools.read_google_doc = registerTool('read_google_doc', gwReadTools.read_google_doc);

  const calendarConnRepo =
    input.googleCalendarConnRepo ?? supabaseGoogleCalendarConnectionRepository;
  const gcalReadTools = createGoogleCalendarReadTools({
    userId: input.userId,
    connRepo: calendarConnRepo,
  });
  tools.list_google_calendars = registerTool('list_google_calendars', gcalReadTools.list_google_calendars);
  tools.read_google_calendar_events = registerTool('read_google_calendar_events', gcalReadTools.read_google_calendar_events);

  if (runMode !== 'plan') {
    const gwDraftTools = createGoogleWorkspaceDraftTools({
      userId: input.userId,
      workspaceId: input.workspaceId,
      sessionId: input.conversationId,
      messageId: input.triggerMessageId,
      runId: input.runId,
      mode: runMode,
      approvalsRepo: input.readRepos.approvals,
      connRepo: workspaceConnRepo,
      filesRepo: workspaceFilesRepo,
    });
    tools.draft_google_sheet_create = registerTool('draft_google_sheet_create', gwDraftTools.draft_google_sheet_create);
    tools.draft_google_sheet_append_rows = registerTool('draft_google_sheet_append_rows', gwDraftTools.draft_google_sheet_append_rows);
    tools.draft_google_sheet_update_range = registerTool('draft_google_sheet_update_range', gwDraftTools.draft_google_sheet_update_range);
    tools.draft_google_doc_create = registerTool('draft_google_doc_create', gwDraftTools.draft_google_doc_create);
    tools.draft_google_doc_edit_text = registerTool('draft_google_doc_edit_text', gwDraftTools.draft_google_doc_edit_text);

    const gcalDraftTools = createGoogleCalendarDraftTools({
      userId: input.userId,
      workspaceId: input.workspaceId,
      sessionId: input.conversationId,
      messageId: input.triggerMessageId,
      runId: input.runId,
      mode: runMode,
      approvalsRepo: input.readRepos.approvals,
      connRepo: calendarConnRepo,
    });
    tools.draft_google_calendar_event_create = registerTool('draft_google_calendar_event_create', gcalDraftTools.draft_google_calendar_event_create);
    tools.draft_google_calendar_event_update = registerTool('draft_google_calendar_event_update', gcalDraftTools.draft_google_calendar_event_update);
  }

  return tools;
}

export async function loadActiveSkillsForMessage(
  skillsRepo: Pick<SkillsRepository, 'listEnabledSkillsByMessageId'> | undefined,
  messageId: string,
  userId: string,
  workspaceId: string,
): Promise<SkillPromptEntry[]> {
  if (skillsRepo?.listEnabledSkillsByMessageId === undefined) {
    return [];
  }
  return skillsRepo.listEnabledSkillsByMessageId(messageId, userId, workspaceId);
}

export async function recordRunFailure(
  agentRepo: AgentRunRepository,
  runId: string,
  userId: string,
  workspaceId: string,
  errorMessage: string,
  stepsUsed: number,
): Promise<void> {
  const failed = await agentRepo.failRun(
    runId,
    userId,
    workspaceId,
    errorMessage,
    stepsUsed,
  );
  if (failed) {
    await agentRepo.appendEvent(
      runId,
      userId,
      workspaceId,
      'run_failed',
      { error: errorMessage, steps_used: stepsUsed },
    );
  }
}

export function buildEmptyFinalTextFallback(params: {
  readonly capturedAskUser: AskUserPayload | null;
  readonly hitMaxSteps: boolean;
  readonly maxSteps: number;
  readonly latestTaskPlan: TaskPlanSnapshot | null;
  readonly loopStopped: boolean;
}): string {
  if (params.capturedAskUser !== null) {
    return params.capturedAskUser.question;
  }
  if (params.hitMaxSteps) {
    const unfinished = (params.latestTaskPlan?.items ?? [])
      .filter((item) => item.status !== 'completed')
      .map((item) => item.title);
    if (unfinished.length > 0) {
      return `Pemrosesan mencapai batas maksimum langkah (${params.maxSteps} langkah) sebelum seluruh tugas selesai. Tugas yang belum tuntas: ${unfinished.join('; ')}. Silakan balas "lanjutkan" untuk meneruskan proses.`;
    }
    return `Pemrosesan mencapai batas maksimum langkah (${params.maxSteps} langkah) sebelum jawaban akhir selesai disusun. Silakan balas "lanjutkan" atau persempit permintaan Anda.`;
  }
  if (params.loopStopped) {
    return 'Pemrosesan dihentikan sementara karena panggilan alat serupa terulang beberapa kali tanpa kemajuan baru. Silakan perjelas permintaan Anda atau coba lagi.';
  }
  return 'Pemrosesan selesai. Silakan periksa halaman Persetujuan bila ada draf aksi baru.';
}

export function buildStepCompletedPayload(
  stepNumber: number,
  finishReason: string,
  toolCallCount: number,
  reasoningText: string | undefined,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    step_number: stepNumber,
    finish_reason: finishReason,
    tool_call_count: toolCallCount,
  };
  if (typeof reasoningText === 'string') {
    const sanitized = sanitizeReasoningText(reasoningText, DEFAULT_REASONING_MAX_CHARS);
    if (sanitized !== null) {
      payload.reasoning = sanitized;
    }
  }
  return payload;
}

export async function persistPartialCancelledAssistantMessage(params: {
  readonly agentRepo: AgentRunRepository;
  readonly runId: string;
  readonly conversationId: string;
  readonly userId: string;
  readonly workspaceId: string;
  readonly partialText: string;
  readonly stepsUsed: number;
  readonly providerName: string;
  readonly modelName: string;
  readonly mode: AgentMode;
}): Promise<void> {
  const trimmed = params.partialText.trim();
  if (trimmed === '') {
    return;
  }
  try {
    await params.agentRepo.saveAssistantMessage({
      conversation_id: params.conversationId,
      user_id: params.userId,
      workspace_id: params.workspaceId,
      content: trimmed,
      parts: [{ type: 'text', text: trimmed }],
      metadata: {
        run_id: params.runId,
        steps_used: params.stepsUsed,
        provider: params.providerName,
        model: params.modelName,
        mode: params.mode,
        cancelled: true,
      },
      idempotency_key: `assistant:${params.runId}`,
    });
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.name : 'unknown';
    console.warn(
      JSON.stringify({
        scope: 'run_orchestrator',
        operation: 'persistPartialCancelledAssistantMessage',
        reason,
      }),
    );
  }
}
