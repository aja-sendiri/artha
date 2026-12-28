import { z } from 'zod';

export const SCHEDULED_TASK_MODES = ['plan', 'manual'] as const;
export const scheduledTaskModeSchema = z.enum(SCHEDULED_TASK_MODES);
export type ScheduledTaskMode = z.infer<typeof scheduledTaskModeSchema>;

export const SCHEDULED_TASK_TYPES = ['once', 'interval', 'cron'] as const;
export const scheduleTypeSchema = z.enum(SCHEDULED_TASK_TYPES);
export type ScheduleType = z.infer<typeof scheduleTypeSchema>;

export const SCHEDULED_TASK_STATUSES = ['active', 'paused', 'completed', 'error'] as const;
export const scheduledTaskStatusSchema = z.enum(SCHEDULED_TASK_STATUSES);
export type ScheduledTaskStatus = z.infer<typeof scheduledTaskStatusSchema>;

export const SCHEDULED_TASK_RUN_STATUSES = [
  'queued',
  'running',
  'completed',
  'failed',
  'skipped',
  'cancelled',
] as const;
export const scheduledTaskRunStatusSchema = z.enum(SCHEDULED_TASK_RUN_STATUSES);
export type ScheduledTaskRunStatus = z.infer<typeof scheduledTaskRunStatusSchema>;

export const SCHEDULED_TASK_TRIGGER_TYPES = ['scheduled', 'retry', 'run_now'] as const;
export const scheduledTaskTriggerTypeSchema = z.enum(SCHEDULED_TASK_TRIGGER_TYPES);
export type ScheduledTaskTriggerType = z.infer<typeof scheduledTaskTriggerTypeSchema>;

export const MAX_ACTIVE_TASKS_PER_WORKSPACE = 10;
export const MAX_SKILLS_PER_TASK = 5;
export const MAX_TASK_NAME_CHARS = 80;
export const MAX_TASK_DESCRIPTION_CHARS = 200;
export const MAX_TASK_PROMPT_CHARS = 2000;
export const MIN_INTERVAL_MINUTES = 60;

export const scheduledTaskResourceSchema = z.object({
  id: z.string(),
  skill_id: z.string().nullable(),
  skill_ids: z.array(z.string()).optional().default([]),
  name: z.string(),
  description: z.string(),
  prompt: z.string(),
  mode: scheduledTaskModeSchema,
  schedule_type: scheduleTypeSchema,
  cron_expr: z.string().nullable(),
  interval_minutes: z.number().int().nullable(),
  run_at: z.string().nullable(),
  timezone: z.string(),
  status: scheduledTaskStatusSchema,
  next_run_at: z.string().nullable(),
  last_run_at: z.string().nullable(),
  last_status: scheduledTaskRunStatusSchema.nullable(),
  consecutive_failures: z.number().int().nonnegative(),
  max_failures: z.number().int().positive(),
  notify_on_complete: z.boolean(),
  notify_on_failure: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type ScheduledTaskResource = z.infer<typeof scheduledTaskResourceSchema>;

export const scheduledTasksListResourceSchema = z.array(scheduledTaskResourceSchema);
export type ScheduledTasksListResource = z.infer<typeof scheduledTasksListResourceSchema>;

export const scheduledTaskRunResourceSchema = z.object({
  id: z.string(),
  task_id: z.string(),
  agent_run_id: z.string().nullable(),
  conversation_id: z.string().nullable(),
  job_id: z.string().nullable(),
  trigger_type: scheduledTaskTriggerTypeSchema,
  scheduled_for: z.string().nullable(),
  status: scheduledTaskRunStatusSchema,
  drafts_created: z.number().int().nonnegative(),
  summary: z.string().nullable(),
  error_message: z.string().nullable(),
  started_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  created_at: z.string(),
});

export type ScheduledTaskRunResource = z.infer<typeof scheduledTaskRunResourceSchema>;

export const scheduledTaskRunsPageSchema = z.object({
  runs: z.array(scheduledTaskRunResourceSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});

export type ScheduledTaskRunsPageResource = z.infer<typeof scheduledTaskRunsPageSchema>;

export const previewScheduleResponseSchema = z.object({
  next_runs: z.array(z.string()),
  timezone: z.string(),
});

export type PreviewScheduleResponse = z.infer<typeof previewScheduleResponseSchema>;

export interface CreateScheduledTaskPayload {
  readonly skill_id?: string | null;
  readonly skill_ids: readonly string[];
  readonly name: string;
  readonly description: string;
  readonly prompt: string;
  readonly mode: ScheduledTaskMode;
  readonly schedule_type: ScheduleType;
  readonly cron_expr: string | null;
  readonly interval_minutes: number | null;
  readonly run_at: string | null;
  readonly timezone: string;
  readonly max_failures: number;
  readonly notify_on_complete: boolean;
  readonly notify_on_failure: boolean;
}

export type UpdateScheduledTaskPayload = Partial<CreateScheduledTaskPayload>;

export interface PreviewSchedulePayload {
  readonly schedule_type: ScheduleType;
  readonly cron_expr: string | null;
  readonly interval_minutes: number | null;
  readonly run_at: string | null;
  readonly timezone: string;
  readonly count: number;
}

export function isScheduledTaskResource(value: unknown): value is ScheduledTaskResource {
  return scheduledTaskResourceSchema.safeParse(value).success;
}

export function isScheduledTasksListResource(value: unknown): value is ScheduledTasksListResource {
  return scheduledTasksListResourceSchema.safeParse(value).success;
}

export function isScheduledTaskRunResource(value: unknown): value is ScheduledTaskRunResource {
  return scheduledTaskRunResourceSchema.safeParse(value).success;
}

export function isScheduledTaskRunsPageResource(
  value: unknown,
): value is ScheduledTaskRunsPageResource {
  return scheduledTaskRunsPageSchema.safeParse(value).success;
}

export function isPreviewScheduleResponse(value: unknown): value is PreviewScheduleResponse {
  return previewScheduleResponseSchema.safeParse(value).success;
}

export function isNullData(value: unknown): value is null {
  return value === null;
}
