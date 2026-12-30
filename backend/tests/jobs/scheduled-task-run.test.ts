import { describe, expect, test } from 'bun:test';
import type { JobRecord } from '../../src/jobs/job-queue.dto.js';
import { createScheduledTaskRunJobHandler } from '../../src/jobs/handlers/scheduled-task-run.js';
import type { ScheduledTaskRunExecutionRepository } from '../../src/jobs/handlers/scheduled-task-run.repository.js';
import type {
  ScheduledTaskRecord,
  ScheduledTaskRunRecord,
} from '../../src/modules/scheduled-tasks/scheduled-tasks.dto.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const WORKSPACE_ID = '22222222-2222-4222-8222-222222222222';
const TASK_ID = '33333333-3333-4333-8333-333333333333';
const RUN_ID = '44444444-4444-4444-8444-444444444444';
const AGENT_RUN_ID = '55555555-5555-4555-8555-555555555555';
const CONV_ID = '66666666-6666-4666-8666-666666666666';
const MSG_ID = '77777777-7777-4777-8777-777777777777';

function makeJob(): JobRecord {
  return {
    id: '88888888-8888-4888-8888-888888888888',
    job_type: 'scheduled_task_run',
    workspace_id: WORKSPACE_ID,
    payload: {
      scheduled_task_run_id: RUN_ID,
      task_id: TASK_ID,
      user_id: USER_ID,
      workspace_id: WORKSPACE_ID,
      trigger_type: 'scheduled',
    },
    idempotency_key: `scheduled_task:${TASK_ID}:2026-12-27T01:00:00.000Z`,
    status: 'running',
    attempts: 1,
    max_attempts: 3,
    run_after: '2026-12-27T01:00:00.000Z',
    locked_at: '2026-12-27T01:00:00.000Z',
    locked_until: '2026-12-27T01:05:00.000Z',
    worker_id: 'worker-test',
    last_error: null,
    created_at: '2026-12-27T01:00:00.000Z',
    updated_at: '2026-12-27T01:00:00.000Z',
  };
}

function makeTask(overrides: Partial<ScheduledTaskRecord> = {}): ScheduledTaskRecord {
  return {
    id: TASK_ID,
    workspace_id: WORKSPACE_ID,
    user_id: USER_ID,
    skill_id: null,
    skill_ids: [],
    name: 'Audit Stok Harian',
    description: '',
    prompt: 'Periksa stok menipis',
    mode: 'manual',
    schedule_type: 'cron',
    cron_expr: '0 8 * * *',
    interval_minutes: null,
    run_at: null,
    timezone: 'Asia/Jakarta',
    status: 'active',
    next_run_at: '2026-12-28T01:00:00.000Z',
    last_run_at: null,
    last_status: null,
    consecutive_failures: 0,
    max_failures: 3,
    notify_on_complete: true,
    notify_on_failure: true,
    created_at: '2026-12-27T00:00:00.000Z',
    updated_at: '2026-12-27T00:00:00.000Z',
    ...overrides,
  };
}

function makeRun(): ScheduledTaskRunRecord {
  return {
    id: RUN_ID,
    task_id: TASK_ID,
    workspace_id: WORKSPACE_ID,
    user_id: USER_ID,
    agent_run_id: null,
    conversation_id: null,
    job_id: null,
    trigger_type: 'scheduled',
    scheduled_for: '2026-12-27T01:00:00.000Z',
    status: 'running',
    drafts_created: 0,
    summary: null,
    error_message: null,
    started_at: '2026-12-27T01:00:00.000Z',
    completed_at: null,
    created_at: '2026-12-27T01:00:00.000Z',
  };
}

function makeExecutionRepo(
  overrides: Partial<ScheduledTaskRunExecutionRepository> = {},
): ScheduledTaskRunExecutionRepository {
  return {
    claimDueTasksAndEnqueue: async () => 0,
    claimRunForExecution: async () => makeRun(),
    findTaskById: async () => makeTask(),
    ensureRunContext: async () => ({
      conversationId: CONV_ID,
      triggerMessageId: MSG_ID,
      agentRunId: AGENT_RUN_ID,
    }),
    countDraftsCreated: async () => 2,
    getAssistantSummary: async () => 'Ditemukan 2 produk dengan stok menipis.',
    finalizeSuccess: async () => {},
    finalizeFailure: async () => ({ autoPaused: false, consecutiveFailures: 1 }),
    finalizeCancelled: async () => {},
    ...overrides,
  };
}

describe('scheduled_task_run job handler', () => {
  test('coerces non-plan modes to manual to preserve HITL invariant', async () => {
    let observedMode: string | null = null;
    const tamperedTask = makeTask({ mode: 'auto' as unknown as 'manual' });
    const repo = makeExecutionRepo({
      findTaskById: async () => tamperedTask,
      ensureRunContext: async ({ safeMode }) => {
        observedMode = safeMode;
        return {
          conversationId: CONV_ID,
          triggerMessageId: MSG_ID,
          agentRunId: AGENT_RUN_ID,
        };
      },
    });

    const handler = createScheduledTaskRunJobHandler({
      repo,
      runOrchestrator: async () => ({
        status: 'completed',
        stepsUsed: 2,
        assistantMessageId: MSG_ID,
      }),
    });

    await handler({ job: makeJob(), signal: new AbortController().signal, attempt: 1 });
    expect(observedMode).toBe('manual');
  });

  test('finalizes success with exact draft count and summary', async () => {
    let capturedSuccess: { draftsCreated: number; waitingInput: boolean; summary: string } | null = null;
    const repo = makeExecutionRepo({
      finalizeSuccess: async (params) => {
        capturedSuccess = {
          draftsCreated: params.draftsCreated,
          waitingInput: params.waitingInput,
          summary: params.summary,
        };
      },
    });

    const handler = createScheduledTaskRunJobHandler({
      repo,
      runOrchestrator: async () => ({
        status: 'completed',
        stepsUsed: 3,
        assistantMessageId: MSG_ID,
      }),
    });

    await handler({ job: makeJob(), signal: new AbortController().signal, attempt: 1 });
    expect(capturedSuccess).toEqual({
      draftsCreated: 2,
      waitingInput: false,
      summary: 'Ditemukan 2 produk dengan stok menipis.',
    });
  });

  test('treats waiting_input as completed follow-up rather than failure', async () => {
    let waitingFlag: boolean | null = null;
    const repo = makeExecutionRepo({
      finalizeSuccess: async (params) => {
        waitingFlag = params.waitingInput;
      },
    });

    const handler = createScheduledTaskRunJobHandler({
      repo,
      runOrchestrator: async () => ({
        status: 'waiting_input',
        stepsUsed: 2,
        assistantMessageId: MSG_ID,
      }),
    });

    await handler({ job: makeJob(), signal: new AbortController().signal, attempt: 1 });
    expect(waitingFlag).toBe(true);
  });

  test('records sanitized failure when orchestrator fails', async () => {
    let capturedError: string | null = null;
    const repo = makeExecutionRepo({
      finalizeFailure: async (params) => {
        capturedError = params.errorMessage;
        return { autoPaused: true, consecutiveFailures: 3 };
      },
    });

    const handler = createScheduledTaskRunJobHandler({
      repo,
      runOrchestrator: async () => ({
        status: 'failed',
        stepsUsed: 1,
        errorMessage: 'Provider timeout',
      }),
    });

    await handler({ job: makeJob(), signal: new AbortController().signal, attempt: 1 });
    expect(capturedError).toBe('Provider timeout');
  });

  test('skips cleanly when run was already claimed by another worker', async () => {
    let called = false;
    const repo = makeExecutionRepo({
      claimRunForExecution: async () => null,
    });
    const handler = createScheduledTaskRunJobHandler({
      repo,
      runOrchestrator: async () => {
        called = true;
        return { status: 'completed', stepsUsed: 1, assistantMessageId: MSG_ID };
      },
    });

    await handler({ job: makeJob(), signal: new AbortController().signal, attempt: 1 });
    expect(called).toBe(false);
  });

  test('does not mark skipped external_abort runs as completed', async () => {
    let successCalled = false;
    let cancelledCalled = false;
    let failureCalled = false;
    const repo = makeExecutionRepo({
      finalizeSuccess: async () => {
        successCalled = true;
      },
      finalizeCancelled: async () => {
        cancelledCalled = true;
      },
      finalizeFailure: async () => {
        failureCalled = true;
        return { autoPaused: false, consecutiveFailures: 1 };
      },
    });
    const handler = createScheduledTaskRunJobHandler({
      repo,
      runOrchestrator: async () => ({
        status: 'skipped',
        reason: 'external_abort',
      }),
    });

    await handler({ job: makeJob(), signal: new AbortController().signal, attempt: 1 });
    expect(successCalled).toBe(false);
    expect(cancelledCalled).toBe(false);
    expect(failureCalled).toBe(false);
  });

  test('cancels non-abort skipped orchestrator runs instead of calling finalizeSuccess', async () => {
    let successCalled = false;
    let cancelledCalled = false;
    const repo = makeExecutionRepo({
      finalizeSuccess: async () => {
        successCalled = true;
      },
      finalizeCancelled: async () => {
        cancelledCalled = true;
      },
    });
    const handler = createScheduledTaskRunJobHandler({
      repo,
      runOrchestrator: async () => ({
        status: 'skipped',
        reason: 'run_not_found',
      }),
    });

    await handler({ job: makeJob(), signal: new AbortController().signal, attempt: 1 });
    expect(successCalled).toBe(false);
    expect(cancelledCalled).toBe(true);
  });

  test('does not call finalizeFailure when finalizeSuccess throws after completed run', async () => {
    let failureCalled = false;
    const repo = makeExecutionRepo({
      finalizeSuccess: async () => {
        throw new Error('transient db write error');
      },
      finalizeFailure: async () => {
        failureCalled = true;
        return { autoPaused: false, consecutiveFailures: 1 };
      },
    });
    const handler = createScheduledTaskRunJobHandler({
      repo,
      runOrchestrator: async () => ({ status: 'completed' }),
    });

    await expect(
      handler({ job: makeJob(), signal: new AbortController().signal, attempt: 1 }),
    ).rejects.toThrow('transient db write error');
    expect(failureCalled).toBe(false);
  });
});
