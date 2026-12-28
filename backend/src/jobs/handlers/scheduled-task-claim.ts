import {
  MISSED_RUN_GRACE_MS,
  SCHEDULED_TASK_COLUMNS,
  SCHEDULED_TASK_RUN_COLUMNS,
  scheduledTaskRowSchema,
  scheduledTaskRunRowSchema,
} from '../../modules/scheduled-tasks/scheduled-tasks.dto.js';
import { computeNextRunAt } from '../../modules/scheduled-tasks/scheduled-tasks.schedule.js';
import { getJobSqlClient } from '../job-queue.js';
import { createBunSqlExecutor, createPostgresJobQueue } from '../postgres-job-queue.js';
import type { SqlQueryExecutor } from '../job-queue.dto.js';

async function recordSkippedSlot(params: {
  readonly txExec: SqlQueryExecutor;
  readonly taskId: string;
  readonly workspaceId: string;
  readonly userId: string;
  readonly scheduledForIso: string;
  readonly reason: string;
  readonly nowIso: string;
  readonly nextStatus: string;
  readonly nextRunIso: string | null;
}): Promise<void> {
  await params.txExec.query(
    `insert into public.scheduled_task_runs
       (task_id, workspace_id, user_id, trigger_type, scheduled_for, status, summary, completed_at)
     values ($1, $2, $3, 'scheduled', $4::timestamptz, 'skipped', $5, $6::timestamptz)
     on conflict (task_id, scheduled_for)
       where trigger_type = 'scheduled' and scheduled_for is not null
     do nothing`,
    [
      params.taskId,
      params.workspaceId,
      params.userId,
      params.scheduledForIso,
      params.reason,
      params.nowIso,
    ],
  );
  await params.txExec.query(
    `update public.scheduled_tasks
     set status = $2,
         next_run_at = $3::timestamptz,
         last_status = 'skipped'
     where id = $1`,
    [params.taskId, params.nextStatus, params.nextRunIso],
  );
}

export async function claimDueTasksAndEnqueue(
  now: Date = new Date(),
  batchSize = 20,
): Promise<number> {
  const sql = getJobSqlClient();
  const safeLimit = Math.min(Math.max(1, Math.trunc(batchSize)), 50);
  const nowIso = now.toISOString();

  return sql.begin(async (tx) => {
    const txExec = createBunSqlExecutor(tx);
    const queue = createPostgresJobQueue(txExec);

    const dueRows = await txExec.query(
      `select ${SCHEDULED_TASK_COLUMNS}
       from public.scheduled_tasks
       where status = 'active'
         and next_run_at is not null
         and next_run_at <= $1::timestamptz
       order by next_run_at asc
       limit $2
       for update skip locked`,
      [nowIso, safeLimit],
    );

    let enqueuedCount = 0;

    for (const rawRow of dueRows) {
      const parsedTask = scheduledTaskRowSchema.safeParse(rawRow);
      if (!parsedTask.success) {
        continue;
      }
      const task = parsedTask.data;
      if (task.next_run_at === null) {
        continue;
      }

      const scheduledFor = new Date(task.next_run_at);
      const scheduledForIso = scheduledFor.toISOString();
      const nextRunDate = task.schedule_type === 'once' ? null : computeNextRunAt(task, now);
      const nextStatus =
        task.schedule_type === 'once' || nextRunDate === null ? 'completed' : 'active';
      const nextRunIso = nextRunDate !== null ? nextRunDate.toISOString() : null;

      const activeRows = await txExec.query(
        `select id
         from public.scheduled_task_runs
         where task_id = $1
           and status in ('queued', 'running')
         limit 1`,
        [task.id],
      );

      if (activeRows.length > 0) {
        await recordSkippedSlot({
          txExec,
          taskId: task.id,
          workspaceId: task.workspace_id,
          userId: task.user_id,
          scheduledForIso,
          reason: 'Dilewati karena eksekusi sebelumnya masih berjalan.',
          nowIso,
          nextStatus,
          nextRunIso,
        });
        continue;
      }

      if (now.getTime() - scheduledFor.getTime() > MISSED_RUN_GRACE_MS) {
        await recordSkippedSlot({
          txExec,
          taskId: task.id,
          workspaceId: task.workspace_id,
          userId: task.user_id,
          scheduledForIso,
          reason: 'Dilewati karena melewati batas toleransi keterlambatan (60 menit).',
          nowIso,
          nextStatus,
          nextRunIso,
        });
        continue;
      }

      const insertedRuns = await txExec.query(
        `insert into public.scheduled_task_runs
           (task_id, workspace_id, user_id, trigger_type, scheduled_for, status)
         values ($1, $2, $3, 'scheduled', $4::timestamptz, 'queued')
         on conflict (task_id, scheduled_for)
           where trigger_type = 'scheduled' and scheduled_for is not null
         do nothing
         returning ${SCHEDULED_TASK_RUN_COLUMNS}`,
        [task.id, task.workspace_id, task.user_id, scheduledForIso],
      );

      if (insertedRuns[0] !== undefined && queue.enqueueScheduledTaskRun !== undefined) {
        const parsedRun = scheduledTaskRunRowSchema.safeParse(insertedRuns[0]);
        if (parsedRun.success) {
          const job = await queue.enqueueScheduledTaskRun(
            {
              scheduled_task_run_id: parsedRun.data.id,
              task_id: task.id,
              user_id: task.user_id,
              workspace_id: task.workspace_id,
              trigger_type: 'scheduled',
            },
            {
              idempotencyKey: `scheduled_task:${task.id}:${scheduledForIso}`,
              tx: txExec,
            },
          );
          await txExec.query(
            `update public.scheduled_task_runs set job_id = $2 where id = $1`,
            [parsedRun.data.id, job.id],
          );
          enqueuedCount += 1;
        }
      }

      await txExec.query(
        `update public.scheduled_tasks
         set status = $2,
             next_run_at = $3::timestamptz
         where id = $1`,
        [task.id, nextStatus, nextRunIso],
      );
    }

    return enqueuedCount;
  });
}
