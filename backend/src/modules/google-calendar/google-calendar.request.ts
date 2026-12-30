import type { Context } from 'hono';
import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import type {
  ConnectGoogleCalendarDto,
  UpdateGoogleCalendarSettingsDto,
} from './google-calendar.dto.js';

const connectBodySchema = z.object({
  code: z.string().trim().min(1, 'Kode otorisasi Google wajib diisi.').max(2048),
  state: z.string().trim().min(1, 'State otorisasi Google wajib diisi.').max(4096),
});

const updateSettingsBodySchema = z
  .object({
    target_workspace_id: z.uuid('Workspace tidak valid.').nullable().optional(),
    default_calendar_id: z
      .string()
      .trim()
      .min(1, 'ID kalender tidak boleh kosong.')
      .max(255)
      .refine((value) => !/[\r\n]/.test(value), 'ID kalender tidak valid.')
      .optional(),
  })
  .refine(
    (value) =>
      value.target_workspace_id !== undefined || value.default_calendar_id !== undefined,
    'Minimal satu pengaturan harus diubah.',
  );

const listEventsQuerySchema = z.object({
  calendar_id: z.string().trim().min(1).max(255).optional(),
  time_min: z.string().trim().min(1).max(64).optional(),
  time_max: z.string().trim().min(1).max(64).optional(),
  q: z.string().trim().max(200).optional(),
  max_results: z.coerce.number().int().min(1).max(50).optional(),
});

async function readJsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppException(400, 'Body permintaan harus berupa JSON valid.');
  }
}

export async function parseConnectCalendarBody(c: Context): Promise<ConnectGoogleCalendarDto> {
  const parsed = connectBodySchema.safeParse(await readJsonBody(c));
  if (!parsed.success) {
    throw new AppException(400, parsed.error.issues[0]?.message ?? 'Permintaan tidak valid.');
  }
  return parsed.data;
}

export async function parseUpdateCalendarSettingsBody(
  c: Context,
): Promise<UpdateGoogleCalendarSettingsDto> {
  const parsed = updateSettingsBodySchema.safeParse(await readJsonBody(c));
  if (!parsed.success) {
    throw new AppException(400, parsed.error.issues[0]?.message ?? 'Permintaan tidak valid.');
  }
  return parsed.data;
}

export function parseListCalendarEventsQuery(c: Context) {
  const parsed = listEventsQuerySchema.safeParse({
    calendar_id: c.req.query('calendar_id'),
    time_min: c.req.query('time_min'),
    time_max: c.req.query('time_max'),
    q: c.req.query('q'),
    max_results: c.req.query('max_results'),
  });
  if (!parsed.success) {
    throw new AppException(400, parsed.error.issues[0]?.message ?? 'Parameter tidak valid.');
  }
  return parsed.data;
}
