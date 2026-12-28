import { AppException } from '../../exceptions/app-exception.js';
import type { SkillsRepository } from '../skills/skills.dto.js';
import {
  MAX_ACTIVE_TASKS_PER_WORKSPACE,
  type CreateScheduledTaskDto,
  type ListScheduledTasksQueryDto,
  type PreviewScheduleDto,
  type ScheduledTaskRecord,
  type UpdateScheduledTaskDto,
} from './scheduled-tasks.dto.js';
import {
  resolveScheduledTaskDeps,
  type ScheduledTasksServiceDeps,
} from './scheduled-tasks.lifecycle.js';
import {
  computeNextRunAt,
  previewNextRuns,
  validateScheduleInput,
  type ScheduleInput,
} from './scheduled-tasks.schedule.js';

export {
  listScheduledTaskRuns,
  pauseScheduledTask,
  resumeScheduledTask,
  runScheduledTaskNow,
  type ScheduledTasksServiceDeps,
} from './scheduled-tasks.lifecycle.js';

async function assertSkillsAccessible(
  skillIds: readonly string[],
  userId: string,
  workspaceId: string,
  skillsRepo: Pick<SkillsRepository, 'findByIdForAccess'>,
): Promise<void> {
  for (const skillId of skillIds) {
    const skill = await skillsRepo.findByIdForAccess(skillId, userId, workspaceId);
    if (skill === null) {
      throw new AppException(400, 'Skill yang dipilih tidak ditemukan di workspace ini.');
    }
  }
}

function buildScheduleShape(input: ScheduleInput): ScheduleInput {
  if (input.schedule_type === 'once') {
    return {
      schedule_type: 'once',
      cron_expr: null,
      interval_minutes: null,
      run_at: input.run_at,
      timezone: input.timezone,
    };
  }
  if (input.schedule_type === 'interval') {
    return {
      schedule_type: 'interval',
      cron_expr: null,
      interval_minutes: input.interval_minutes,
      run_at: null,
      timezone: input.timezone,
    };
  }
  return {
    schedule_type: 'cron',
    cron_expr: input.cron_expr,
    interval_minutes: null,
    run_at: null,
    timezone: input.timezone,
  };
}

export async function listScheduledTasks(
  userId: string,
  workspaceId: string,
  query: ListScheduledTasksQueryDto,
  deps?: ScheduledTasksServiceDeps,
): Promise<ScheduledTaskRecord[]> {
  return resolveScheduledTaskDeps(deps).repo.list(userId, workspaceId, query);
}

export async function getScheduledTaskById(
  id: string,
  userId: string,
  workspaceId: string,
  deps?: ScheduledTasksServiceDeps,
): Promise<ScheduledTaskRecord> {
  const row = await resolveScheduledTaskDeps(deps).repo.findById(id, userId, workspaceId);
  if (row === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }
  return row;
}

export function previewSchedule(
  input: PreviewScheduleDto,
  deps?: Pick<ScheduledTasksServiceDeps, 'now'>,
): { readonly next_runs: string[]; readonly timezone: string } {
  const now = (deps?.now ?? (() => new Date()))();
  const normalized = buildScheduleShape(input);
  const validation = validateScheduleInput(normalized, now);
  if (!validation.ok) {
    throw new AppException(400, validation.message);
  }
  return {
    next_runs: previewNextRuns(normalized, input.count, now),
    timezone: normalized.timezone,
  };
}

export async function createScheduledTask(
  userId: string,
  workspaceId: string,
  input: CreateScheduledTaskDto,
  deps?: ScheduledTasksServiceDeps,
): Promise<ScheduledTaskRecord> {
  const resolved = resolveScheduledTaskDeps(deps);
  const now = resolved.now();

  const normalized = buildScheduleShape(input);
  const validation = validateScheduleInput(normalized, now);
  if (!validation.ok) {
    throw new AppException(400, validation.message);
  }

  const normalizedSkillIds =
    input.skill_ids.length > 0
      ? Array.from(new Set(input.skill_ids))
      : input.skill_id !== null
        ? [input.skill_id]
        : [];
  await assertSkillsAccessible(normalizedSkillIds, userId, workspaceId, resolved.skillsRepo);

  const activeCount = await resolved.repo.countActive(userId, workspaceId);
  if (activeCount >= MAX_ACTIVE_TASKS_PER_WORKSPACE) {
    throw new AppException(
      400,
      `Batas maksimal ${MAX_ACTIVE_TASKS_PER_WORKSPACE} jadwal aktif per workspace telah tercapai.`,
    );
  }

  const nextRun = computeNextRunAt(normalized, now);
  if (nextRun === null) {
    throw new AppException(400, 'Tidak dapat menentukan waktu eksekusi berikutnya.');
  }

  const created = await resolved.repo.create(userId, workspaceId, {
    ...input,
    skill_ids: normalizedSkillIds,
    skill_id: normalizedSkillIds[0] ?? null,
    ...normalized,
    next_run_at: nextRun.toISOString(),
  });

  await resolved.repo.appendAuditLog({
    userId,
    workspaceId,
    entityId: created.id,
    event: 'scheduled_task_created',
    metadata: {
      name: created.name,
      schedule_type: created.schedule_type,
      mode: created.mode,
      timezone: created.timezone,
    },
  });

  return created;
}

export async function updateScheduledTask(
  id: string,
  userId: string,
  workspaceId: string,
  input: UpdateScheduledTaskDto,
  deps?: ScheduledTasksServiceDeps,
): Promise<ScheduledTaskRecord> {
  const resolved = resolveScheduledTaskDeps(deps);
  const existing = await resolved.repo.findById(id, userId, workspaceId);
  if (existing === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }

  if (input.skill_ids !== undefined) {
    await assertSkillsAccessible(input.skill_ids, userId, workspaceId, resolved.skillsRepo);
  } else if (input.skill_id !== undefined && input.skill_id !== null) {
    await assertSkillsAccessible([input.skill_id], userId, workspaceId, resolved.skillsRepo);
  }

  const scheduleChanged =
    input.schedule_type !== undefined ||
    input.cron_expr !== undefined ||
    input.interval_minutes !== undefined ||
    input.run_at !== undefined ||
    input.timezone !== undefined;

  let nextRunAt: string | null | undefined;
  let normalizedSchedule: Partial<ScheduleInput> = {};

  if (scheduleChanged) {
    const mergedType = input.schedule_type ?? existing.schedule_type;
    const candidate: ScheduleInput = {
      schedule_type: mergedType,
      cron_expr:
        input.cron_expr !== undefined
          ? input.cron_expr
          : mergedType === 'cron'
            ? existing.cron_expr
            : null,
      interval_minutes:
        input.interval_minutes !== undefined
          ? input.interval_minutes
          : mergedType === 'interval'
            ? existing.interval_minutes
            : null,
      run_at:
        input.run_at !== undefined
          ? input.run_at
          : mergedType === 'once'
            ? existing.run_at
            : null,
      timezone: input.timezone ?? existing.timezone,
    };

    const now = resolved.now();
    const normalized = buildScheduleShape(candidate);
    const validation = validateScheduleInput(normalized, now);
    if (!validation.ok) {
      throw new AppException(400, validation.message);
    }

    normalizedSchedule = normalized;
    if (existing.status === 'active') {
      const computed = computeNextRunAt(normalized, now);
      if (computed === null) {
        throw new AppException(400, 'Tidak dapat menentukan waktu eksekusi berikutnya.');
      }
      nextRunAt = computed.toISOString();
    }
  }

  const updated = await resolved.repo.update(id, userId, workspaceId, {
    ...input,
    ...normalizedSchedule,
    ...(nextRunAt !== undefined ? { next_run_at: nextRunAt } : {}),
  });
  if (updated === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }

  await resolved.repo.appendAuditLog({
    userId,
    workspaceId,
    entityId: updated.id,
    event: 'scheduled_task_updated',
    metadata: { schedule_changed: scheduleChanged },
  });

  return updated;
}

export async function deleteScheduledTask(
  id: string,
  userId: string,
  workspaceId: string,
  deps?: ScheduledTasksServiceDeps,
): Promise<void> {
  const resolved = resolveScheduledTaskDeps(deps);
  const existing = await resolved.repo.findById(id, userId, workspaceId);
  if (existing === null) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }

  await resolved.repo.cancelQueuedRuns(id, userId, workspaceId);
  const deleted = await resolved.repo.remove(id, userId, workspaceId);
  if (!deleted) {
    throw new AppException(404, 'Jadwal tidak ditemukan.');
  }

  await resolved.repo.appendAuditLog({
    userId,
    workspaceId,
    entityId: id,
    event: 'scheduled_task_deleted',
    metadata: { name: existing.name },
  });
}
