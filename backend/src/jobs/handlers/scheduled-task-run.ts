import { z } from 'zod';
import {
  runAgentOrchestration,
  type AgentOrchestrationInput,
  type AgentOrchestrationOutcome,
  type AgentOrchestratorDependencies,
} from '../../modules/chat/agent/run-orchestrator.js';
import { createSupabaseAgentRunRepository } from '../../modules/chat/agent/agent.repository.js';
import { resolveDefaultGmailTools } from '../../modules/chat/agent/run-orchestrator.helpers.js';
import { createSupabaseFileContextRepository } from '../../modules/chat/tools/file-context.repository.js';
import { createSupabaseReadToolsRepositories } from '../../modules/chat/tools/read-tools.js';
import { supabaseApprovalsRepository } from '../../modules/approvals/approvals.service.js';
import { defaultActionPolicyRepository } from '../../modules/chat/chat-policies.repository.js';
import { defaultSkillsRepository } from '../../modules/skills/skills.repository.js';
import { getLanguageModel } from '../../lib/ai.js';
import { sanitizeJobError } from '../postgres-job-queue.js';
import type { JobHandler } from '../worker-runner.js';
import {
  createSupabaseScheduledTaskRunRepository,
  type ScheduledTaskRunExecutionRepository,
} from './scheduled-task-run.repository.js';

export const SCHEDULED_TASKS_POLL_INTERVAL_MS = 60_000;

export const scheduledTaskRunJobPayloadSchema = z.object({
  scheduled_task_run_id: z.uuid(),
  task_id: z.uuid(),
  user_id: z.uuid(),
  workspace_id: z.uuid(),
  trigger_type: z.enum(['scheduled', 'retry', 'run_now']),
});

export interface ScheduledTaskRunHandlerDeps {
  readonly repo?: ScheduledTaskRunExecutionRepository | undefined;
  readonly runOrchestrator?: (
    input: AgentOrchestrationInput,
  ) => Promise<AgentOrchestrationOutcome>;
}

function defaultOrchestratorRunner(
  override?: Partial<AgentOrchestratorDependencies>,
): (input: AgentOrchestrationInput) => Promise<AgentOrchestrationOutcome> {
  const deps: AgentOrchestratorDependencies = {
    agentRepo: override?.agentRepo ?? createSupabaseAgentRunRepository(),
    readRepos: override?.readRepos ?? {
      ...createSupabaseReadToolsRepositories(),
      approvals: supabaseApprovalsRepository,
    },
    fileRepo: override?.fileRepo ?? createSupabaseFileContextRepository(),
    gmailTools: resolveDefaultGmailTools(override?.gmailTools),
    policyRepo: override?.policyRepo ?? defaultActionPolicyRepository,
    skillsRepo: override?.skillsRepo ?? defaultSkillsRepository,
    getModel: override?.getModel ?? (() => getLanguageModel()),
  };
  return (input) => runAgentOrchestration(input, deps);
}

function toSafeScheduledMode(mode: string): 'plan' | 'manual' {
  return mode === 'plan' ? 'plan' : 'manual';
}

export function createScheduledTaskRunJobHandler(
  deps?: ScheduledTaskRunHandlerDeps,
): JobHandler {
  const repo = deps?.repo ?? createSupabaseScheduledTaskRunRepository();
  const runAgent = deps?.runOrchestrator ?? defaultOrchestratorRunner();

  return async ({ job, signal }) => {
    const parsed = scheduledTaskRunJobPayloadSchema.safeParse(job.payload);
    if (!parsed.success) {
      throw new Error('Invalid scheduled_task_run job payload.');
    }

    const { scheduled_task_run_id, task_id, user_id, workspace_id } = parsed.data;
    const claimedRun = await repo.claimRunForExecution(
      scheduled_task_run_id,
      user_id,
      workspace_id,
      job.attempts > 1,
    );
    if (claimedRun === null) {
      return;
    }

    const task = await repo.findTaskById(task_id, user_id, workspace_id);
    if (task === null) {
      await repo.finalizeCancelled({
        runId: claimedRun.id,
        taskId: task_id,
        userId: user_id,
        workspaceId: workspace_id,
      });
      return;
    }

    const safeMode = toSafeScheduledMode(task.mode);

    let finalizingSuccess = false;
    try {
      const context = await repo.ensureRunContext({
        run: claimedRun,
        task,
        safeMode,
      });

      const outcome = await runAgent({
        runId: context.agentRunId,
        conversationId: context.conversationId,
        userId: user_id,
        workspaceId: workspace_id,
        triggerMessageId: context.triggerMessageId,
        attempt: job.attempts,
        signal,
      });

      if (outcome.status === 'cancelled') {
        await repo.finalizeCancelled({
          runId: claimedRun.id,
          taskId: task.id,
          userId: user_id,
          workspaceId: workspace_id,
        });
        return;
      }

      if (outcome.status === 'skipped') {
        if (outcome.reason === 'external_abort') {
          return;
        }
        await repo.finalizeCancelled({
          runId: claimedRun.id,
          taskId: task.id,
          userId: user_id,
          workspaceId: workspace_id,
        });
        return;
      }

      if (outcome.status === 'failed') {
        await repo.finalizeFailure({
          runId: claimedRun.id,
          taskId: task.id,
          userId: user_id,
          workspaceId: workspace_id,
          errorMessage: outcome.errorMessage,
          maxFailures: task.max_failures,
          notifyOnFailure: task.notify_on_failure,
          taskName: task.name,
        });
        return;
      }

      const draftsCreated = await repo.countDraftsCreated(
        context.agentRunId,
        user_id,
        workspace_id,
      );
      const rawSummary = await repo.getAssistantSummary(
        context.agentRunId,
        user_id,
        workspace_id,
      );
      const cleanedSummary = (rawSummary ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000);

      finalizingSuccess = true;
      await repo.finalizeSuccess({
        runId: claimedRun.id,
        taskId: task.id,
        userId: user_id,
        workspaceId: workspace_id,
        draftsCreated,
        summary: cleanedSummary,
        notifyOnComplete: task.notify_on_complete,
        taskName: task.name,
        waitingInput: outcome.status === 'waiting_input',
      });
    } catch (error: unknown) {
      if (finalizingSuccess) {
        throw error;
      }
      await repo.finalizeFailure({
        runId: claimedRun.id,
        taskId: task.id,
        userId: user_id,
        workspaceId: workspace_id,
        errorMessage: sanitizeJobError(error),
        maxFailures: task.max_failures,
        notifyOnFailure: task.notify_on_failure,
        taskName: task.name,
      });
    }
  };
}

export interface ScheduledTasksScheduler {
  stop(): void;
}

export function startScheduledTasksScheduler(options: {
  readonly claimDueTasks: () => Promise<number>;
  readonly intervalMs?: number | undefined;
}): ScheduledTasksScheduler {
  const intervalMs = options.intervalMs ?? SCHEDULED_TASKS_POLL_INTERVAL_MS;
  let stopped = false;
  let running = false;

  const runTick = async (): Promise<void> => {
    if (stopped || running) {
      return;
    }
    running = true;
    let finalizingSuccess = false;
    try {
      await options.claimDueTasks();
    } catch (error: unknown) {
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          event: 'scheduled_tasks_scheduler_error',
          error: sanitizeJobError(error),
        }),
      );
    } finally {
      running = false;
    }
  };

  void runTick();
  const timer = setInterval(() => {
    void runTick();
  }, intervalMs);
  timer.unref?.();

  return {
    stop(): void {
      stopped = true;
      clearInterval(timer);
    },
  };
}
