import type {
  ScheduledTaskRecord,
  ScheduledTaskResource,
  ScheduledTaskRunRecord,
  ScheduledTaskRunResource,
} from './scheduled-tasks.dto.js';

export function toScheduledTaskResource(row: ScheduledTaskRecord): ScheduledTaskResource {
  const skillIds =
    row.skill_ids.length > 0
      ? row.skill_ids
      : row.skill_id !== null
        ? [row.skill_id]
        : [];
  return {
    id: row.id,
    skill_id: row.skill_id,
    skill_ids: skillIds,
    name: row.name,
    description: row.description,
    prompt: row.prompt,
    mode: row.mode,
    schedule_type: row.schedule_type,
    cron_expr: row.cron_expr,
    interval_minutes: row.interval_minutes,
    run_at: row.run_at,
    timezone: row.timezone,
    status: row.status,
    next_run_at: row.next_run_at,
    last_run_at: row.last_run_at,
    last_status: row.last_status,
    consecutive_failures: row.consecutive_failures,
    max_failures: row.max_failures,
    notify_on_complete: row.notify_on_complete,
    notify_on_failure: row.notify_on_failure,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function toScheduledTasksListResource(
  rows: readonly ScheduledTaskRecord[],
): ScheduledTaskResource[] {
  return rows.map(toScheduledTaskResource);
}

export function toScheduledTaskRunResource(
  row: ScheduledTaskRunRecord,
): ScheduledTaskRunResource {
  return {
    id: row.id,
    task_id: row.task_id,
    agent_run_id: row.agent_run_id,
    conversation_id: row.conversation_id,
    job_id: row.job_id,
    trigger_type: row.trigger_type,
    scheduled_for: row.scheduled_for,
    status: row.status,
    drafts_created: row.drafts_created,
    summary: row.summary,
    error_message: row.error_message,
    started_at: row.started_at,
    completed_at: row.completed_at,
    created_at: row.created_at,
  };
}

export function toScheduledTaskRunsListResource(
  rows: readonly ScheduledTaskRunRecord[],
): ScheduledTaskRunResource[] {
  return rows.map(toScheduledTaskRunResource);
}
