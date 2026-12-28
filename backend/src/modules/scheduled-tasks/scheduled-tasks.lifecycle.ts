import { AppException } from '../../exceptions/app-exception.js';
import type { JobQueue } from '../../jobs/job-queue.dto.js';
import { getJobQueue } from '../../jobs/job-queue.js';
import type { SkillsRepository } from '../skills/skills.dto.js';
import { defaultSkillsRepository } from '../skills/skills.repository.js';
import {
  MAX_ACTIVE_TASKS_PER_WORKSPACE,
  type ListScheduledTaskRunsQueryDto,
  type ScheduledTaskRecord,
  type ScheduledTaskRunRecord,
  type ScheduledTaskRunsPageDto,
  type ScheduledTasksRepository,
} from './scheduled-tasks.dto.js';
import { defaultScheduledTasksRepository } from './scheduled-tasks.repository.js';
import { computeNextRunAt } from './scheduled-tasks.schedule.js';

export interface ScheduledTasksServiceDeps {
  readonly repo?: ScheduledTasksRepository | undefined;
  readonly skillsRepo?: Pick<SkillsRepository, 'findByIdForAccess'> | undefined;
  readonly jobQueue?: JobQueue | undefined;
  readonly now?: (() => Date) | undefined;
}

export function resolveScheduledTaskDeps(deps?: ScheduledTasksServiceDeps) {
  return {
    repo: deps?.repo ?? defaultScheduledTasksRepository,
    skillsRepo: deps?.skillsRepo ?? defaultSkillsRepository,
    resolveJobQueue: () => deps?.jobQueue ?? getJobQueue(),
    now: deps?.now ?? (() => new Date()),
  };
}

export async function pauseScheduledTask(
  id: string,
  userId: string,
  workspaceId: string,
  deps?: ScheduledTasksServiceDeps,
): Promise<ScheduledTaskRecord> {
  const resolved = resolveScheduledTaskDeps(deps);
  const existing = await resolved.repo.findById(id, userId, workspaceId);
  if (existing === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }
  if (existing.status === 'paused') {
    return existing;
  }

  const updated = await resolved.repo.update(id, userId, workspaceId, {
    status: 'paused',
    next_run_at: null,
  });
  if (updated === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }

  await resolved.repo.appendAuditLog({
    userId,
    workspaceId,
    entityId: updated.id,
    event: 'scheduled_task_paused',
    metadata: { previous_status: existing.status },
  });

  return updated;
}

export async function resumeScheduledTask(
  id: string,
  userId: string,
  workspaceId: string,
  deps?: ScheduledTasksServiceDeps,
): Promise<ScheduledTaskRecord> {
  const resolved = resolveScheduledTaskDeps(deps);
  const existing = await resolved.repo.findById(id, userId, workspaceId);
  if (existing === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }

  if (existing.status !== 'active') {
    const activeCount = await resolved.repo.countActive(userId, workspaceId);
    if (activeCount >= MAX_ACTIVE_TASKS_PER_WORKSPACE) {
      throw new AppException(
        400,
        `Batas maksimal ${MAX_ACTIVE_TASKS_PER_WORKSPACE} jadwal aktif per workspace telah tercapai.`,
      );
    }
  }

  const nextRun = computeNextRunAt(existing, resolved.now());
  if (nextRun === null) {
    throw new AppException(
      400,
      'Jadwal ini sudah melewati waktu eksekusi. Perbarui jadwal sebelum mengaktifkan ulang.',
    );
  }

  const updated = await resolved.repo.update(id, userId, workspaceId, {
    status: 'active',
    next_run_at: nextRun.toISOString(),
    consecutive_failures: 0,
  });
  if (updated === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }

  await resolved.repo.appendAuditLog({
    userId,
    workspaceId,
    entityId: updated.id,
    event: 'scheduled_task_resumed',
    metadata: { previous_status: existing.status, next_run_at: updated.next_run_at },
  });

  return updated;
}

export async function runScheduledTaskNow(
  id: string,
  userId: string,
  workspaceId: string,
  deps?: ScheduledTasksServiceDeps,
): Promise<ScheduledTaskRunRecord> {
  const resolved = resolveScheduledTaskDeps(deps);
  const task = await resolved.repo.findById(id, userId, workspaceId);
  if (task === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }

  const active = await resolved.repo.hasActiveRun(id, userId, workspaceId);
  if (active) {
    throw new AppException(409, 'Jadwal ini sedang berjalan atau masih dalam antrean.');
  }

  const queue = resolved.resolveJobQueue();
  if (queue.enqueueScheduledTaskRun === undefined) {
    throw new AppException(503, 'Antrean pekerjaan jadwal belum tersedia.');
  }

  const run = await resolved.repo.createManualRun(task, 'run_now');
  try {
    const job = await queue.enqueueScheduledTaskRun(
      {
        scheduled_task_run_id: run.id,
        task_id: task.id,
        user_id: userId,
        workspace_id: workspaceId,
        trigger_type: 'run_now',
      },
      { idempotencyKey: `scheduled_task_run:${run.id}` },
    );

    const attached = await resolved.repo.attachJobToRun(run.id, job.id, userId, workspaceId);

    await resolved.repo.appendAuditLog({
      userId,
      workspaceId,
      entityId: task.id,
      event: 'scheduled_task_run_now',
      metadata: { run_id: run.id, job_id: job.id },
    });

    return attached;
  } catch (error: unknown) {
    if (resolved.repo.cancelRunById !== undefined) {
      await resolved.repo.cancelRunById(run.id, userId, workspaceId);
    } else {
      await resolved.repo.cancelQueuedRuns(task.id, userId, workspaceId);
    }
    throw error;
  }
}

export async function listScheduledTaskRuns(
  taskId: string,
  userId: string,
  workspaceId: string,
  query: ListScheduledTaskRunsQueryDto,
  deps?: ScheduledTasksServiceDeps,
): Promise<ScheduledTaskRunsPageDto> {
  const resolved = resolveScheduledTaskDeps(deps);
  const task = await resolved.repo.findById(taskId, userId, workspaceId);
  if (task === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }
  return resolved.repo.listRuns(taskId, userId, workspaceId, query);
}
