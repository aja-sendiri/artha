import { describe, expect, test } from 'bun:test';
import { AppException } from '../../src/exceptions/app-exception.js';
import type { JobQueue, JobRecord } from '../../src/jobs/job-queue.dto.js';
import type {
  ScheduledTaskRecord,
  ScheduledTaskRunRecord,
  ScheduledTasksRepository,
} from '../../src/modules/scheduled-tasks/scheduled-tasks.dto.js';
import {
  computeNextRunAt,
  isValidTimezone,
  previewNextRuns,
  validateScheduleInput,
} from '../../src/modules/scheduled-tasks/scheduled-tasks.schedule.js';
import { toScheduledTaskResource } from '../../src/modules/scheduled-tasks/scheduled-tasks.resource.js';
import {
  createScheduledTask,
  pauseScheduledTask,
  previewSchedule,
  resumeScheduledTask,
  runScheduledTaskNow,
  updateScheduledTask,
} from '../../src/modules/scheduled-tasks/scheduled-tasks.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const WORKSPACE_ID = '22222222-2222-4222-8222-222222222222';
const SKILL_ID = '33333333-3333-4333-8333-333333333333';
const TASK_ID = '44444444-4444-4444-8444-444444444444';
const RUN_ID = '55555555-5555-4555-8555-555555555555';
const JOB_ID = '66666666-6666-4666-8666-666666666666';
const FIXED_NOW = new Date('2026-12-27T01:00:00.000Z');

function makeTask(overrides: Partial<ScheduledTaskRecord> = {}): ScheduledTaskRecord {
  return {
    id: TASK_ID,
    workspace_id: WORKSPACE_ID,
    user_id: USER_ID,
    skill_id: null,
    skill_ids: [],
    name: 'Rekap Stok Harian',
    description: 'Cek stok menipis tiap pagi',
    prompt: 'Periksa produk dengan stok di bawah ambang minimum.',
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
    created_at: FIXED_NOW.toISOString(),
    updated_at: FIXED_NOW.toISOString(),
    ...overrides,
  };
}

function makeRun(overrides: Partial<ScheduledTaskRunRecord> = {}): ScheduledTaskRunRecord {
  return {
    id: RUN_ID,
    task_id: TASK_ID,
    workspace_id: WORKSPACE_ID,
    user_id: USER_ID,
    agent_run_id: null,
    conversation_id: null,
    job_id: null,
    trigger_type: 'run_now',
    scheduled_for: FIXED_NOW.toISOString(),
    status: 'queued',
    drafts_created: 0,
    summary: null,
    error_message: null,
    started_at: null,
    completed_at: null,
    created_at: FIXED_NOW.toISOString(),
    ...overrides,
  };
}

function makeMockRepo(overrides: Partial<ScheduledTasksRepository> = {}): ScheduledTasksRepository {
  return {
    list: async () => [],
    findById: async () => makeTask(),
    countActive: async () => 0,
    create: async (_u, _w, input) =>
      makeTask({
        name: input.name,
        description: input.description,
        prompt: input.prompt,
        mode: input.mode,
        schedule_type: input.schedule_type,
        cron_expr: input.cron_expr,
        interval_minutes: input.interval_minutes,
        run_at: input.run_at,
        timezone: input.timezone,
        next_run_at: input.next_run_at,
      }),
    update: async (_id, _u, _w, input) =>
      makeTask({
        ...input,
        status: input.status ?? 'active',
        next_run_at: input.next_run_at !== undefined ? input.next_run_at : '2026-12-28T01:00:00.000Z',
        consecutive_failures: input.consecutive_failures ?? 0,
      }),
    remove: async () => true,
    hasActiveRun: async () => false,
    createManualRun: async () => makeRun(),
    attachJobToRun: async (_runId, jobId) => makeRun({ job_id: jobId }),
    cancelQueuedRuns: async () => {},
    listRuns: async () => ({ rows: [], total: 0 }),
    appendAuditLog: async () => {},
    ...overrides,
  };
}

function makeMockJobQueue(): JobQueue {
  const job: JobRecord = {
    id: JOB_ID,
    job_type: 'scheduled_task_run',
    workspace_id: WORKSPACE_ID,
    payload: {},
    idempotency_key: `scheduled_task_run:${RUN_ID}`,
    status: 'queued',
    attempts: 0,
    max_attempts: 3,
    run_after: FIXED_NOW.toISOString(),
    locked_at: null,
    locked_until: null,
    worker_id: null,
    last_error: null,
    created_at: FIXED_NOW.toISOString(),
    updated_at: FIXED_NOW.toISOString(),
  };

  return {
    enqueueAgentRun: async () => job,
    enqueueApprovedAction: async () => job,
    enqueueSendEmail: async () => job,
    enqueueScheduledTaskRun: async () => job,
    updateProgress: async () => {},
    claimNextJob: async () => null,
    completeJob: async () => true,
    failJob: async () => null,
    reclaimExpiredLeases: async () => 0,
    renewLease: async () => true,
  };
}

describe('scheduled-tasks schedule helper', () => {
  test('validates Indonesian IANA timezones and rejects unknown zones', () => {
    expect(isValidTimezone('Asia/Jakarta')).toBe(true);
    expect(isValidTimezone('Asia/Makassar')).toBe(true);
    expect(isValidTimezone('Asia/Jayapura')).toBe(true);
    expect(isValidTimezone('Invalid/Zone')).toBe(false);
  });

  test('computes cron next runs in Asia/Jakarta (WIB UTC+7)', () => {
    const runs = previewNextRuns(
      {
        schedule_type: 'cron',
        cron_expr: '0 8 * * *',
        interval_minutes: null,
        run_at: null,
        timezone: 'Asia/Jakarta',
      },
      3,
      new Date('2026-12-27T00:00:00.000Z'),
    );

    expect(runs).toEqual([
      '2026-12-27T01:00:00.000Z',
      '2026-12-28T01:00:00.000Z',
      '2026-12-29T01:00:00.000Z',
    ]);
  });

  test('rejects sloppy cron ranges and sub-60-minute cadences', () => {
    const subHour = validateScheduleInput(
      {
        schedule_type: 'cron',
        cron_expr: '*/15 * * * *',
        interval_minutes: null,
        run_at: null,
        timezone: 'Asia/Jakarta',
      },
      FIXED_NOW,
    );
    expect(subHour.ok).toBe(false);

    const sloppy = validateScheduleInput(
      {
        schedule_type: 'cron',
        cron_expr: '/60 * * * *',
        interval_minutes: null,
        run_at: null,
        timezone: 'Asia/Jakarta',
      },
      FIXED_NOW,
    );
    expect(sloppy.ok).toBe(false);

    const badInterval = validateScheduleInput(
      {
        schedule_type: 'interval',
        cron_expr: null,
        interval_minutes: 30,
        run_at: null,
        timezone: 'Asia/Jakarta',
      },
      FIXED_NOW,
    );
    expect(badInterval.ok).toBe(false);
  });

  test('rejects past one-shot timestamp and accepts future timestamp', () => {
    const past = validateScheduleInput(
      {
        schedule_type: 'once',
        cron_expr: null,
        interval_minutes: null,
        run_at: '2026-12-26T00:00:00.000Z',
        timezone: 'Asia/Jakarta',
      },
      FIXED_NOW,
    );
    expect(past.ok).toBe(false);

    const next = computeNextRunAt(
      {
        schedule_type: 'once',
        cron_expr: null,
        interval_minutes: null,
        run_at: '2026-12-28T02:00:00.000Z',
        timezone: 'Asia/Jakarta',
      },
      FIXED_NOW,
    );
    expect(next?.toISOString()).toBe('2026-12-28T02:00:00.000Z');
  });
});

describe('scheduled-tasks service', () => {
  test('enforces active task cap of 10 per workspace', async () => {
    const repo = makeMockRepo({ countActive: async () => 10 });
    await expect(
      createScheduledTask(
        USER_ID,
        WORKSPACE_ID,
        {
          skill_id: null,
          skill_ids: [],
          name: 'Cek Stok Malam',
          description: '',
          prompt: 'Ringkas stok produk',
          mode: 'manual',
          schedule_type: 'interval',
          cron_expr: null,
          interval_minutes: 120,
          run_at: null,
          timezone: 'Asia/Jakarta',
          max_failures: 3,
          notify_on_complete: true,
          notify_on_failure: true,
        },
        { repo, now: () => FIXED_NOW },
      ),
    ).rejects.toBeInstanceOf(AppException);
  });

  test('validates skill accessibility and strips internal fields in resource', async () => {
    const repo = makeMockRepo();
    const missingSkillRepo = { findByIdForAccess: async () => null };
    await expect(
      createScheduledTask(
        USER_ID,
        WORKSPACE_ID,
        {
          skill_id: SKILL_ID,
          skill_ids: [SKILL_ID],
          name: 'Pakai Skill',
          description: '',
          prompt: 'Cek stok',
          mode: 'plan',
          schedule_type: 'interval',
          cron_expr: null,
          interval_minutes: 60,
          run_at: null,
          timezone: 'Asia/Jakarta',
          max_failures: 3,
          notify_on_complete: true,
          notify_on_failure: true,
        },
        { repo, skillsRepo: missingSkillRepo, now: () => FIXED_NOW },
      ),
    ).rejects.toThrow('Skill yang dipilih tidak ditemukan');

    const resource = toScheduledTaskResource(makeTask({ skill_ids: [SKILL_ID] }));
    expect('user_id' in resource).toBe(false);
    expect('workspace_id' in resource).toBe(false);
    expect(resource.skill_ids).toEqual([SKILL_ID]);
  });

  test('validates multiple skill_ids and rejects when any skill is missing', async () => {
    const secondSkillId = '77777777-7777-4777-8777-777777777777';
    let savedSkillIds: readonly string[] = [];
    const repo = makeMockRepo({
      create: async (_u, _w, input) => {
        savedSkillIds = input.skill_ids;
        return makeTask({ skill_id: input.skill_id, skill_ids: [...input.skill_ids] });
      },
    });
    const skillsRepo = {
      findByIdForAccess: async (id: string) =>
        id === SKILL_ID || id === secondSkillId
          ? ({ id } as unknown as NonNullable<Awaited<ReturnType<import('../../src/modules/skills/skills.dto.js').SkillsRepository['findByIdForAccess']>>>)
          : null,
    };

    const created = await createScheduledTask(
      USER_ID,
      WORKSPACE_ID,
      {
        skill_id: SKILL_ID,
        skill_ids: [SKILL_ID, secondSkillId, SKILL_ID],
        name: 'Multi Skill',
        description: '',
        prompt: 'Cek stok dan tagihan',
        mode: 'manual',
        schedule_type: 'interval',
        cron_expr: null,
        interval_minutes: 60,
        run_at: null,
        timezone: 'Asia/Jakarta',
        max_failures: 3,
        notify_on_complete: true,
        notify_on_failure: true,
      },
      { repo, skillsRepo, now: () => FIXED_NOW },
    );

    expect(savedSkillIds).toEqual([SKILL_ID, secondSkillId]);
    expect(created.skill_ids).toEqual([SKILL_ID, secondSkillId]);
  });

  test('previewSchedule returns 3 upcoming timestamps for valid cron', () => {
    const result = previewSchedule(
      {
        schedule_type: 'cron',
        cron_expr: '0 9 * * 1-5',
        interval_minutes: null,
        run_at: null,
        timezone: 'Asia/Jakarta',
        count: 3,
      },
      { now: () => FIXED_NOW },
    );
    expect(result.next_runs).toHaveLength(3);
    expect(result.timezone).toBe('Asia/Jakarta');
  });

  test('pause sets status paused and resume resets consecutive_failures', async () => {
    let capturedPatch: Record<string, unknown> | null = null;
    const repo = makeMockRepo({
      findById: async () => makeTask({ status: 'paused', consecutive_failures: 3, next_run_at: null }),
      update: async (_id, _u, _w, input) => {
        capturedPatch = input as Record<string, unknown>;
        return makeTask({
          status: input.status ?? 'active',
          consecutive_failures: input.consecutive_failures ?? 0,
          next_run_at: input.next_run_at ?? null,
        });
      },
    });

    const resumed = await resumeScheduledTask(TASK_ID, USER_ID, WORKSPACE_ID, {
      repo,
      now: () => FIXED_NOW,
    });
    expect(resumed.status).toBe('active');
    expect(capturedPatch).not.toBeNull();
    expect(capturedPatch?.consecutive_failures).toBe(0);

    const activeRepo = makeMockRepo({ findById: async () => makeTask({ status: 'active' }) });
    const paused = await pauseScheduledTask(TASK_ID, USER_ID, WORKSPACE_ID, {
      repo: activeRepo,
      now: () => FIXED_NOW,
    });
    expect(paused.status).toBe('paused');
  });

  test('runScheduledTaskNow returns 409 when active run exists and queues otherwise', async () => {
    const busyRepo = makeMockRepo({ hasActiveRun: async () => true });
    await expect(
      runScheduledTaskNow(TASK_ID, USER_ID, WORKSPACE_ID, {
        repo: busyRepo,
        jobQueue: makeMockJobQueue(),
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const readyRepo = makeMockRepo({ hasActiveRun: async () => false });
    const run = await runScheduledTaskNow(TASK_ID, USER_ID, WORKSPACE_ID, {
      repo: readyRepo,
      jobQueue: makeMockJobQueue(),
    });
    expect(run.job_id).toBe(JOB_ID);
  });

  test('updateScheduledTask recomputes next_run_at when schedule changes', async () => {
    let capturedNext: string | null | undefined;
    const repo = makeMockRepo({
      update: async (_id, _u, _w, input) => {
        capturedNext = input.next_run_at;
        return makeTask({ next_run_at: input.next_run_at ?? null });
      },
    });
    await updateScheduledTask(
      TASK_ID,
      USER_ID,
      WORKSPACE_ID,
      { interval_minutes: 120, schedule_type: 'interval', cron_expr: null },
      { repo, now: () => FIXED_NOW },
    );
    expect(capturedNext).toBe('2026-12-27T03:00:00.000Z');
  });

  test('runScheduledTaskNow cancels only the failed run id when enqueue fails', async () => {
    let cancelledRunId: string | null = null;
    let cancelledAllCalled = false;
    const repo = makeMockRepo({
      hasActiveRun: async () => false,
      createManualRun: async () => makeRun({ id: RUN_ID }),
      cancelQueuedRuns: async () => {
        cancelledAllCalled = true;
      },
      cancelRunById: async (runId) => {
        cancelledRunId = runId;
      },
    });
    const failingQueue: JobQueue = {
      ...makeMockJobQueue(),
      enqueueScheduledTaskRun: async () => {
        throw new Error('queue down');
      },
    };

    await expect(
      runScheduledTaskNow(TASK_ID, USER_ID, WORKSPACE_ID, {
        repo,
        jobQueue: failingQueue,
      }),
    ).rejects.toThrow('queue down');

    expect(cancelledRunId).toBe(RUN_ID);
    expect(cancelledAllCalled).toBe(false);
  });

  test('request schema accepts 5 skill_ids and rejects 6 skill_ids', async () => {
    const { parseCreateScheduledTaskRequest } = await import(
      '../../src/modules/scheduled-tasks/scheduled-tasks.request.js'
    );
    const makeCtx = (skillIds: string[]) =>
      ({
        req: {
          json: async () => ({
            name: 'Multi Skill Cap',
            prompt: 'Cek ringkasan',
            schedule_type: 'interval',
            interval_minutes: 60,
            skill_ids: skillIds,
          }),
        },
      }) as unknown as import('hono').Context;

    const fiveIds = [
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000003',
      '10000000-0000-4000-8000-000000000004',
      '10000000-0000-4000-8000-000000000005',
    ];
    const parsedFive = await parseCreateScheduledTaskRequest(makeCtx(fiveIds));
    expect(parsedFive.skill_ids).toHaveLength(5);

    const sixIds = [...fiveIds, '10000000-0000-4000-8000-000000000006'];
    await expect(parseCreateScheduledTaskRequest(makeCtx(sixIds))).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
