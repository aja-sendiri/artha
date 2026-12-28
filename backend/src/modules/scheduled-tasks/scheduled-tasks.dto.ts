import { z } from 'zod';
import { nullableTimestampSchema, timestampSchema } from '../../lib/db-helpers.js';
import { MAX_SKILL_IDS_PER_MESSAGE } from '../skills/skills.dto.js';
import type { ScheduleType } from './scheduled-tasks.schedule.js';

export const SCHEDULED_TASK_MODES = ['plan', 'manual'] as const;
export type ScheduledTaskMode = (typeof SCHEDULED_TASK_MODES)[number];

export const SCHEDULED_TASK_TYPES = ['once', 'interval', 'cron'] as const;

export const SCHEDULED_TASK_STATUSES = ['active', 'paused', 'completed', 'error'] as const;
export type ScheduledTaskStatus = (typeof SCHEDULED_TASK_STATUSES)[number];

export const SCHEDULED_TASK_RUN_STATUSES = [
  'queued',
  'running',
  'completed',
  'failed',
  'skipped',
  'cancelled',
] as const;
export type ScheduledTaskRunStatus = (typeof SCHEDULED_TASK_RUN_STATUSES)[number];

export const SCHEDULED_TASK_TRIGGER_TYPES = ['scheduled', 'retry', 'run_now'] as const;
export type ScheduledTaskTriggerType = (typeof SCHEDULED_TASK_TRIGGER_TYPES)[number];

export const MIN_TASK_NAME_CHARS = 2;
export const MAX_TASK_NAME_CHARS = 80;
export const MAX_TASK_DESCRIPTION_CHARS = 200;
export const MAX_TASK_PROMPT_CHARS = 2000;
export const MAX_ACTIVE_TASKS_PER_WORKSPACE = 10;
export const MAX_SKILL_IDS_PER_TASK = MAX_SKILL_IDS_PER_MESSAGE;
export const DEFAULT_MAX_FAILURES = 3;
export const MIN_MAX_FAILURES = 1;
export const MAX_MAX_FAILURES = 10;
export const MISSED_RUN_GRACE_MS = 60 * 60 * 1000;
export const DEFAULT_RUNS_LIMIT = 20;
export const MAX_RUNS_LIMIT = 100;

export const SCHEDULED_TASK_COLUMNS =
  'id, workspace_id, user_id, skill_id, name, description, prompt, mode, schedule_type, cron_expr, interval_minutes, run_at, timezone, status, next_run_at, last_run_at, last_status, consecutive_failures, max_failures, notify_on_complete, notify_on_failure, created_at, updated_at';

export const SCHEDULED_TASK_RUN_COLUMNS =
  'id, task_id, workspace_id, user_id, agent_run_id, conversation_id, job_id, trigger_type, scheduled_for, status, drafts_created, summary, error_message, started_at, completed_at, created_at';

export const scheduledTaskRowSchema = z.object({
  id: z.string(),
  workspace_id: z.string(),
  user_id: z.string(),
  skill_id: z.string().nullable(),
  skill_ids: z.array(z.string()).optional().default([]),
  name: z.string(),
  description: z.string(),
  prompt: z.string(),
  mode: z.enum(SCHEDULED_TASK_MODES),
  schedule_type: z.enum(SCHEDULED_TASK_TYPES),
  cron_expr: z.string().nullable(),
  interval_minutes: z.number().int().nullable(),
  run_at: nullableTimestampSchema,
  timezone: z.string(),
  status: z.enum(SCHEDULED_TASK_STATUSES),
  next_run_at: nullableTimestampSchema,
  last_run_at: nullableTimestampSchema,
  last_status: z.enum(SCHEDULED_TASK_RUN_STATUSES).nullable(),
  consecutive_failures: z.number().int().nonnegative(),
  max_failures: z.number().int().positive(),
  notify_on_complete: z.boolean(),
  notify_on_failure: z.boolean(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

export type ScheduledTaskRecord = z.infer<typeof scheduledTaskRowSchema>;

export const scheduledTaskRunRowSchema = z.object({
  id: z.string(),
  task_id: z.string(),
  workspace_id: z.string(),
  user_id: z.string(),
  agent_run_id: z.string().nullable(),
  conversation_id: z.string().nullable(),
  job_id: z.string().nullable(),
  trigger_type: z.enum(SCHEDULED_TASK_TRIGGER_TYPES),
  scheduled_for: nullableTimestampSchema,
  status: z.enum(SCHEDULED_TASK_RUN_STATUSES),
  drafts_created: z.number().int().nonnegative(),
  summary: z.string().nullable(),
  error_message: z.string().nullable(),
  started_at: nullableTimestampSchema,
  completed_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

export type ScheduledTaskRunRecord = z.infer<typeof scheduledTaskRunRowSchema>;

export interface ScheduledTaskResource {
  readonly id: string;
  readonly skill_id: string | null;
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
  readonly status: ScheduledTaskStatus;
  readonly next_run_at: string | null;
  readonly last_run_at: string | null;
  readonly last_status: ScheduledTaskRunStatus | null;
  readonly consecutive_failures: number;
  readonly max_failures: number;
  readonly notify_on_complete: boolean;
  readonly notify_on_failure: boolean;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface ScheduledTaskRunResource {
  readonly id: string;
  readonly task_id: string;
  readonly agent_run_id: string | null;
  readonly conversation_id: string | null;
  readonly job_id: string | null;
  readonly trigger_type: ScheduledTaskTriggerType;
  readonly scheduled_for: string | null;
  readonly status: ScheduledTaskRunStatus;
  readonly drafts_created: number;
  readonly summary: string | null;
  readonly error_message: string | null;
  readonly started_at: string | null;
  readonly completed_at: string | null;
  readonly created_at: string;
}

export interface ListScheduledTasksQueryDto {
  readonly status?: ScheduledTaskStatus | undefined;
}

export interface ListScheduledTaskRunsQueryDto {
  readonly limit: number;
  readonly offset: number;
}

export interface CreateScheduledTaskDto {
  readonly skill_id: string | null;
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

export interface UpdateScheduledTaskDto {
  readonly skill_id?: string | null | undefined;
  readonly skill_ids?: readonly string[] | undefined;
  readonly name?: string | undefined;
  readonly description?: string | undefined;
  readonly prompt?: string | undefined;
  readonly mode?: ScheduledTaskMode | undefined;
  readonly schedule_type?: ScheduleType | undefined;
  readonly cron_expr?: string | null | undefined;
  readonly interval_minutes?: number | null | undefined;
  readonly run_at?: string | null | undefined;
  readonly timezone?: string | undefined;
  readonly max_failures?: number | undefined;
  readonly notify_on_complete?: boolean | undefined;
  readonly notify_on_failure?: boolean | undefined;
}

export interface PreviewScheduleDto {
  readonly schedule_type: ScheduleType;
  readonly cron_expr: string | null;
  readonly interval_minutes: number | null;
  readonly run_at: string | null;
  readonly timezone: string;
  readonly count: number;
}

export interface CreateScheduledTaskDbInput extends CreateScheduledTaskDto {
  readonly next_run_at: string | null;
}

export interface UpdateScheduledTaskDbInput extends UpdateScheduledTaskDto {
  readonly status?: ScheduledTaskStatus | undefined;
  readonly next_run_at?: string | null | undefined;
  readonly consecutive_failures?: number | undefined;
}

export interface ScheduledTaskRunsPageDto {
  readonly rows: readonly ScheduledTaskRunRecord[];
  readonly total: number;
}

export interface ScheduledTasksRepository {
  list(
    userId: string,
    workspaceId: string,
    query: ListScheduledTasksQueryDto,
  ): Promise<ScheduledTaskRecord[]>;
  findById(
    id: string,
    userId: string,
    workspaceId: string,
  ): Promise<ScheduledTaskRecord | null>;
  countActive(userId: string, workspaceId: string): Promise<number>;
  create(
    userId: string,
    workspaceId: string,
    input: CreateScheduledTaskDbInput,
  ): Promise<ScheduledTaskRecord>;
  update(
    id: string,
    userId: string,
    workspaceId: string,
    input: UpdateScheduledTaskDbInput,
  ): Promise<ScheduledTaskRecord | null>;
  remove(id: string, userId: string, workspaceId: string): Promise<boolean>;
  hasActiveRun(taskId: string, userId: string, workspaceId: string): Promise<boolean>;
  createManualRun(
    task: ScheduledTaskRecord,
    triggerType: ScheduledTaskTriggerType,
  ): Promise<ScheduledTaskRunRecord>;
  attachJobToRun(
    runId: string,
    jobId: string,
    userId: string,
    workspaceId: string,
  ): Promise<ScheduledTaskRunRecord>;
  cancelQueuedRuns(taskId: string, userId: string, workspaceId: string): Promise<void>;
  cancelRunById?(runId: string, userId: string, workspaceId: string): Promise<void>;
  listRuns(
    taskId: string,
    userId: string,
    workspaceId: string,
    query: ListScheduledTaskRunsQueryDto,
  ): Promise<ScheduledTaskRunsPageDto>;
  appendAuditLog(entry: {
    readonly userId: string;
    readonly workspaceId: string;
    readonly entityId: string;
    readonly event: string;
    readonly metadata: Record<string, unknown>;
  }): Promise<void>;
}
