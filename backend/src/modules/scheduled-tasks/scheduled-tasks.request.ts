import type { Context } from 'hono';
import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { stripControlAndBidiChars } from '../skills/skills.request.js';
import {
  DEFAULT_MAX_FAILURES,
  DEFAULT_RUNS_LIMIT,
  MAX_MAX_FAILURES,
  MAX_RUNS_LIMIT,
  MAX_SKILL_IDS_PER_TASK,
  MAX_TASK_DESCRIPTION_CHARS,
  MAX_TASK_NAME_CHARS,
  MAX_TASK_PROMPT_CHARS,
  MIN_MAX_FAILURES,
  MIN_TASK_NAME_CHARS,
  SCHEDULED_TASK_MODES,
  SCHEDULED_TASK_STATUSES,
  SCHEDULED_TASK_TYPES,
  type CreateScheduledTaskDto,
  type ListScheduledTaskRunsQueryDto,
  type ListScheduledTasksQueryDto,
  type PreviewScheduleDto,
  type UpdateScheduledTaskDto,
} from './scheduled-tasks.dto.js';
import {
  DEFAULT_PREVIEW_COUNT,
  DEFAULT_TIMEZONE,
  MAX_PREVIEW_COUNT,
  MIN_CADENCE_MINUTES,
} from './scheduled-tasks.schedule.js';

const uuidParamSchema = z.uuid('ID jadwal harus berupa UUID valid.');

const nameSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, false).trim())
  .pipe(
    z
      .string()
      .min(MIN_TASK_NAME_CHARS, `Nama jadwal minimal ${MIN_TASK_NAME_CHARS} karakter.`)
      .max(MAX_TASK_NAME_CHARS, `Nama jadwal maksimal ${MAX_TASK_NAME_CHARS} karakter.`),
  );

const descriptionSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, false).trim())
  .pipe(
    z
      .string()
      .max(MAX_TASK_DESCRIPTION_CHARS, `Deskripsi maksimal ${MAX_TASK_DESCRIPTION_CHARS} karakter.`),
  );

const promptSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, true).trim())
  .pipe(
    z
      .string()
      .min(1, 'Instruksi tugas tidak boleh kosong.')
      .max(MAX_TASK_PROMPT_CHARS, `Instruksi tugas maksimal ${MAX_TASK_PROMPT_CHARS} karakter.`),
  );

const cronExprSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, false).trim())
  .pipe(z.string().min(9, 'Ekspresi cron tidak valid.').max(100, 'Ekspresi cron terlalu panjang.'));

const timezoneSchema = z
  .string()
  .transform((value) => stripControlAndBidiChars(value, false).trim())
  .pipe(z.string().min(1, 'Zona waktu wajib diisi.').max(64, 'Zona waktu terlalu panjang.'));

const runAtSchema = z
  .string()
  .datetime({ offset: true, message: 'Format waktu eksekusi harus ISO-8601 yang valid.' });

const skillIdsSchema = z
  .array(z.uuid('ID skill harus berupa UUID valid.'))
  .max(MAX_SKILL_IDS_PER_TASK, `Maksimal ${MAX_SKILL_IDS_PER_TASK} skill per jadwal.`)
  .transform((ids) => Array.from(new Set(ids)));

const createTaskBodySchema = z
  .object({
    skill_id: z.uuid('ID skill harus berupa UUID valid.').nullable().optional(),
    skill_ids: skillIdsSchema.optional(),
    name: nameSchema,
    description: descriptionSchema.optional().default(''),
    prompt: promptSchema,
    mode: z.enum(SCHEDULED_TASK_MODES).optional().default('manual'),
    schedule_type: z.enum(SCHEDULED_TASK_TYPES),
    cron_expr: cronExprSchema.nullable().optional().default(null),
    interval_minutes: z
      .number()
      .int('Interval harus berupa bilangan bulat.')
      .min(MIN_CADENCE_MINUTES, `Interval eksekusi minimal ${MIN_CADENCE_MINUTES} menit.`)
      .nullable()
      .optional()
      .default(null),
    run_at: runAtSchema.nullable().optional().default(null),
    timezone: timezoneSchema.optional().default(DEFAULT_TIMEZONE),
    max_failures: z
      .number()
      .int()
      .min(MIN_MAX_FAILURES)
      .max(MAX_MAX_FAILURES)
      .optional()
      .default(DEFAULT_MAX_FAILURES),
    notify_on_complete: z.boolean().optional().default(true),
    notify_on_failure: z.boolean().optional().default(true),
  })
  .strict();

const updateTaskBodySchema = z
  .object({
    skill_id: z.uuid('ID skill harus berupa UUID valid.').nullable().optional(),
    skill_ids: skillIdsSchema.optional(),
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
    prompt: promptSchema.optional(),
    mode: z.enum(SCHEDULED_TASK_MODES).optional(),
    schedule_type: z.enum(SCHEDULED_TASK_TYPES).optional(),
    cron_expr: cronExprSchema.nullable().optional(),
    interval_minutes: z
      .number()
      .int('Interval harus berupa bilangan bulat.')
      .min(MIN_CADENCE_MINUTES, `Interval eksekusi minimal ${MIN_CADENCE_MINUTES} menit.`)
      .nullable()
      .optional(),
    run_at: runAtSchema.nullable().optional(),
    timezone: timezoneSchema.optional(),
    max_failures: z.number().int().min(MIN_MAX_FAILURES).max(MAX_MAX_FAILURES).optional(),
    notify_on_complete: z.boolean().optional(),
    notify_on_failure: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    'Minimal satu field harus diubah.',
  );

const previewScheduleBodySchema = z
  .object({
    schedule_type: z.enum(SCHEDULED_TASK_TYPES),
    cron_expr: cronExprSchema.nullable().optional().default(null),
    interval_minutes: z
      .number()
      .int()
      .min(MIN_CADENCE_MINUTES, `Interval eksekusi minimal ${MIN_CADENCE_MINUTES} menit.`)
      .nullable()
      .optional()
      .default(null),
    run_at: runAtSchema.nullable().optional().default(null),
    timezone: timezoneSchema.optional().default(DEFAULT_TIMEZONE),
    count: z
      .number()
      .int()
      .min(1)
      .max(MAX_PREVIEW_COUNT)
      .optional()
      .default(DEFAULT_PREVIEW_COUNT),
  })
  .strict();

function formatValidationMessage(error: z.ZodError): string {
  const firstIssue = error.issues[0];
  return firstIssue !== undefined ? firstIssue.message : 'Validasi gagal.';
}

async function readJsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppException(400, 'Body permintaan harus berupa JSON valid.');
  }
}

export function parseScheduledTaskIdParam(c: Context): string {
  const parsed = uuidParamSchema.safeParse(c.req.param('id'));
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  return parsed.data;
}

export function parseListScheduledTasksQuery(c: Context): ListScheduledTasksQueryDto {
  const rawStatus = c.req.query('status')?.trim().toLowerCase();
  if (rawStatus === undefined || rawStatus === '') {
    return {};
  }
  const parsed = z.enum(SCHEDULED_TASK_STATUSES).safeParse(rawStatus);
  if (!parsed.success) {
    throw new AppException(400, 'Query status jadwal tidak valid.');
  }
  return { status: parsed.data };
}

export function parseListScheduledTaskRunsQuery(c: Context): ListScheduledTaskRunsQueryDto {
  const rawLimit = c.req.query('limit');
  const rawOffset = c.req.query('offset');

  let limit = DEFAULT_RUNS_LIMIT;
  if (rawLimit !== undefined && rawLimit.trim() !== '') {
    const parsedLimit = Number(rawLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > MAX_RUNS_LIMIT) {
      throw new AppException(400, `Query limit harus antara 1 dan ${MAX_RUNS_LIMIT}.`);
    }
    limit = parsedLimit;
  }

  let offset = 0;
  if (rawOffset !== undefined && rawOffset.trim() !== '') {
    const parsedOffset = Number(rawOffset);
    if (!Number.isInteger(parsedOffset) || parsedOffset < 0) {
      throw new AppException(400, 'Query offset harus berupa bilangan bulat >= 0.');
    }
    offset = parsedOffset;
  }

  return { limit, offset };
}

export async function parseCreateScheduledTaskRequest(c: Context): Promise<CreateScheduledTaskDto> {
  const body = await readJsonBody(c);
  const parsed = createTaskBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  const skillIds =
    parsed.data.skill_ids !== undefined
      ? parsed.data.skill_ids
      : parsed.data.skill_id != null
        ? [parsed.data.skill_id]
        : [];
  return {
    ...parsed.data,
    skill_ids: skillIds,
    skill_id: skillIds[0] ?? null,
  };
}

export async function parseUpdateScheduledTaskRequest(c: Context): Promise<UpdateScheduledTaskDto> {
  const body = await readJsonBody(c);
  const parsed = updateTaskBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  if (parsed.data.skill_ids !== undefined) {
    return {
      ...parsed.data,
      skill_id: parsed.data.skill_ids[0] ?? null,
    };
  }
  if (parsed.data.skill_id !== undefined) {
    return {
      ...parsed.data,
      skill_ids: parsed.data.skill_id !== null ? [parsed.data.skill_id] : [],
    };
  }
  return parsed.data;
}

export async function parsePreviewScheduleRequest(c: Context): Promise<PreviewScheduleDto> {
  const body = await readJsonBody(c);
  const parsed = previewScheduleBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new AppException(400, formatValidationMessage(parsed.error));
  }
  return parsed.data;
}
