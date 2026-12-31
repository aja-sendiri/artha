import { AppException } from '../../exceptions/app-exception.js';
import { getJobSqlClient } from '../../jobs/job-queue.js';
import { createBunSqlExecutor } from '../../jobs/postgres-job-queue.js';
import { isUniqueViolation } from '../../lib/db-helpers.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import {
  SCHEDULED_TASK_COLUMNS,
  SCHEDULED_TASK_RUN_COLUMNS,
  scheduledTaskRowSchema,
  scheduledTaskRunRowSchema,
  type ScheduledTaskRecord,
  type ScheduledTaskRunRecord,
  type ScheduledTasksRepository,
} from './scheduled-tasks.dto.js';

function failQuery(action: string, message: string): never {
  console.error(`Failed to ${action}:`, message);
  throw new AppException(500, 'Terjadi kesalahan pada server. Silakan coba lagi.');
}

function parseTaskRow(raw: unknown): ScheduledTaskRecord {
  const parsed = scheduledTaskRowSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppException(500, 'Data scheduled_tasks dari basis data tidak valid.');
  }
  return parsed.data;
}

function parseRunRow(raw: unknown): ScheduledTaskRunRecord {
  const parsed = scheduledTaskRunRowSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppException(500, 'Data scheduled_task_runs dari basis data tidak valid.');
  }
  return parsed.data;
}

async function hydrateTasksSkills(tasks: ScheduledTaskRecord[]): Promise<ScheduledTaskRecord[]> {
  if (tasks.length === 0) return [];
  const taskIds = tasks.map((task) => task.id);
  const { data, error } = await getSupabaseAdmin()
    .from('scheduled_task_skills')
    .select('task_id, skill_id')
    .in('task_id', taskIds)
    .order('created_at', { ascending: true });

  if (error !== null) failQuery('load scheduled task skills', error.message);

  const byTask = new Map<string, string[]>();
  for (const raw of data ?? []) {
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'task_id' in raw &&
      'skill_id' in raw &&
      typeof raw.task_id === 'string' &&
      typeof raw.skill_id === 'string'
    ) {
      const list = byTask.get(raw.task_id) ?? [];
      if (!list.includes(raw.skill_id)) {
        list.push(raw.skill_id);
      }
      byTask.set(raw.task_id, list);
    }
  }

  return tasks.map((task) => {
    const linked = byTask.get(task.id);
    const skillIds =
      linked !== undefined && linked.length > 0
        ? linked
        : task.skill_id !== null
          ? [task.skill_id]
          : [];
    return { ...task, skill_ids: skillIds };
  });
}

async function syncTaskSkills(taskId: string, skillIds: readonly string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(skillIds));
  const sql = getJobSqlClient();
  try {
    await sql.begin(async (tx) => {
      const txExec = createBunSqlExecutor(tx);
      await txExec.query(`delete from public.scheduled_task_skills where task_id = $1`, [taskId]);
      if (uniqueIds.length === 0) return;
      const placeholders = uniqueIds.map((_, index) => `($1, $${index + 2})`).join(', ');
      await txExec.query(
        `insert into public.scheduled_task_skills (task_id, skill_id) values ${placeholders}`,
        [taskId, ...uniqueIds],
      );
    });
  } catch (error: unknown) {
    failQuery(
      'sync scheduled task skills',
      error instanceof Error ? error.message : 'unknown error',
    );
  }
}

export function createSupabaseScheduledTasksRepository(): ScheduledTasksRepository {
  return {
    async list(userId, workspaceId, query) {
      let builder = getSupabaseAdmin()
        .from('scheduled_tasks')
        .select(SCHEDULED_TASK_COLUMNS)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .order('updated_at', { ascending: false });

      if (query.status !== undefined) {
        builder = builder.eq('status', query.status);
      }

      const { data, error } = await builder;
      if (error !== null) failQuery('list scheduled tasks', error.message);
      return hydrateTasksSkills((data ?? []).map(parseTaskRow));
    },

    async findById(id, userId, workspaceId) {
      const { data, error } = await getSupabaseAdmin()
        .from('scheduled_tasks')
        .select(SCHEDULED_TASK_COLUMNS)
        .eq('id', id)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .maybeSingle();

      if (error !== null) failQuery('fetch scheduled task', error.message);
      if (data === null) return null;
      const [hydrated] = await hydrateTasksSkills([parseTaskRow(data)]);
      return hydrated ?? null;
    },

    async countActive(userId, workspaceId) {
      const { count, error } = await getSupabaseAdmin()
        .from('scheduled_tasks')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .eq('status', 'active');

      if (error !== null) failQuery('count active scheduled tasks', error.message);
      return count ?? 0;
    },

    async create(userId, workspaceId, input) {
      const { data, error } = await getSupabaseAdmin()
        .from('scheduled_tasks')
        .insert({
          user_id: userId,
          workspace_id: workspaceId,
          skill_id: input.skill_id,
          name: input.name,
          description: input.description,
          prompt: input.prompt,
          mode: input.mode,
          schedule_type: input.schedule_type,
          cron_expr: input.cron_expr,
          interval_minutes: input.interval_minutes,
          run_at: input.run_at,
          timezone: input.timezone,
          status: 'active',
          next_run_at: input.next_run_at,
          consecutive_failures: 0,
          max_failures: input.max_failures,
          notify_on_complete: input.notify_on_complete,
          notify_on_failure: input.notify_on_failure,
        })
        .select(SCHEDULED_TASK_COLUMNS)
        .single();

      if (error !== null) failQuery('create scheduled task', error.message);
      const created = parseTaskRow(data);
      const nextSkillIds =
        input.skill_ids.length > 0
          ? input.skill_ids
          : input.skill_id !== null
            ? [input.skill_id]
            : [];
      await syncTaskSkills(created.id, nextSkillIds);
      return { ...created, skill_ids: Array.from(new Set(nextSkillIds)) };
    },

    async update(id, userId, workspaceId, input) {
      const patch: Record<string, unknown> = {};
      if (input.skill_id !== undefined) patch.skill_id = input.skill_id;
      if (input.name !== undefined) patch.name = input.name;
      if (input.description !== undefined) patch.description = input.description;
      if (input.prompt !== undefined) patch.prompt = input.prompt;
      if (input.mode !== undefined) patch.mode = input.mode;
      if (input.schedule_type !== undefined) patch.schedule_type = input.schedule_type;
      if (input.cron_expr !== undefined) patch.cron_expr = input.cron_expr;
      if (input.interval_minutes !== undefined) patch.interval_minutes = input.interval_minutes;
      if (input.run_at !== undefined) patch.run_at = input.run_at;
      if (input.timezone !== undefined) patch.timezone = input.timezone;
      if (input.max_failures !== undefined) patch.max_failures = input.max_failures;
      if (input.notify_on_complete !== undefined) patch.notify_on_complete = input.notify_on_complete;
      if (input.notify_on_failure !== undefined) patch.notify_on_failure = input.notify_on_failure;
      if (input.status !== undefined) patch.status = input.status;
      if (input.next_run_at !== undefined) patch.next_run_at = input.next_run_at;
      if (input.consecutive_failures !== undefined) {
        patch.consecutive_failures = input.consecutive_failures;
      }

      const { data, error } = await getSupabaseAdmin()
        .from('scheduled_tasks')
        .update(patch)
        .eq('id', id)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .select(SCHEDULED_TASK_COLUMNS)
        .maybeSingle();

      if (error !== null) failQuery('update scheduled task', error.message);
      if (data === null) return null;
      const updated = parseTaskRow(data);
      if (input.skill_ids !== undefined) {
        await syncTaskSkills(updated.id, input.skill_ids);
      } else if (input.skill_id !== undefined) {
        await syncTaskSkills(updated.id, input.skill_id !== null ? [input.skill_id] : []);
      }
      const [hydrated] = await hydrateTasksSkills([updated]);
      return hydrated ?? updated;
    },

    async remove(id, userId, workspaceId) {
      const { data, error } = await getSupabaseAdmin()
        .from('scheduled_tasks')
        .delete()
        .eq('id', id)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .select('id');

      if (error !== null) failQuery('delete scheduled task', error.message);
      return (data ?? []).length > 0;
    },

    async hasActiveRun(taskId, userId, workspaceId) {
      const { count, error } = await getSupabaseAdmin()
        .from('scheduled_task_runs')
        .select('id', { count: 'exact', head: true })
        .eq('task_id', taskId)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .in('status', ['queued', 'running']);

      if (error !== null) failQuery('check active scheduled run', error.message);
      return (count ?? 0) > 0;
    },

    async createManualRun(task, triggerType) {
      const { data, error } = await getSupabaseAdmin()
        .from('scheduled_task_runs')
        .insert({
          task_id: task.id,
          workspace_id: task.workspace_id,
          user_id: task.user_id,
          trigger_type: triggerType,
          scheduled_for: new Date().toISOString(),
          status: 'queued',
        })
        .select(SCHEDULED_TASK_RUN_COLUMNS)
        .single();

      if (error !== null) {
        if (isUniqueViolation(error)) {
          throw new AppException(409, 'Jadwal ini sedang berjalan atau masih dalam antrean.');
        }
        failQuery('create manual scheduled run', error.message);
      }
      return parseRunRow(data);
    },

    async attachJobToRun(runId, jobId, userId, workspaceId) {
      const { data, error } = await getSupabaseAdmin()
        .from('scheduled_task_runs')
        .update({ job_id: jobId })
        .eq('id', runId)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .select(SCHEDULED_TASK_RUN_COLUMNS)
        .single();

      if (error !== null) failQuery('attach job to scheduled run', error.message);
      return parseRunRow(data);
    },

    async cancelQueuedRuns(taskId, userId, workspaceId) {
      const { error } = await getSupabaseAdmin()
        .from('scheduled_task_runs')
        .update({
          status: 'cancelled',
          completed_at: new Date().toISOString(),
        })
        .eq('task_id', taskId)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .eq('status', 'queued');

      if (error !== null) failQuery('cancel queued scheduled runs', error.message);
    },

    async cancelRunById(runId, userId, workspaceId) {
      const { error } = await getSupabaseAdmin()
        .from('scheduled_task_runs')
        .update({
          status: 'cancelled',
          completed_at: new Date().toISOString(),
        })
        .eq('id', runId)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .eq('status', 'queued');

      if (error !== null) failQuery('cancel scheduled run by id', error.message);
    },

    async listRuns(taskId, userId, workspaceId, query) {
      const { data, count, error } = await getSupabaseAdmin()
        .from('scheduled_task_runs')
        .select(SCHEDULED_TASK_RUN_COLUMNS, { count: 'exact' })
        .eq('task_id', taskId)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .range(query.offset, query.offset + query.limit - 1);

      if (error !== null) failQuery('list scheduled task runs', error.message);
      return {
        rows: (data ?? []).map(parseRunRow),
        total: count ?? 0,
      };
    },

    async appendAuditLog(entry) {
      const { error } = await getSupabaseAdmin()
        .from('audit_logs')
        .insert({
          user_id: entry.userId,
          workspace_id: entry.workspaceId,
          entity_type: 'scheduled_task',
          entity_id: entry.entityId,
          event: entry.event,
          metadata: entry.metadata,
        });

      if (error !== null) {
        console.error('Failed to write scheduled_task audit log:', error.message);
      }
    },
  };
}

export const defaultScheduledTasksRepository = createSupabaseScheduledTasksRepository();
