import { Cron } from 'croner';

export const DEFAULT_TIMEZONE = 'Asia/Jakarta';
export const MIN_CADENCE_MINUTES = 60;
export const MIN_CADENCE_MS = MIN_CADENCE_MINUTES * 60 * 1000;
export const DEFAULT_PREVIEW_COUNT = 3;
export const MAX_PREVIEW_COUNT = 5;

export type ScheduleType = 'once' | 'interval' | 'cron';

export interface ScheduleInput {
  readonly schedule_type: ScheduleType;
  readonly cron_expr: string | null;
  readonly interval_minutes: number | null;
  readonly run_at: string | null;
  readonly timezone: string;
}

const SUPPORTED_TIMEZONES: ReadonlySet<string> = (() => {
  try {
    return new Set(Intl.supportedValuesOf('timeZone'));
  } catch {
    return new Set([
      'Asia/Jakarta',
      'Asia/Makassar',
      'Asia/Jayapura',
      'UTC',
    ]);
  }
})();

export function isValidTimezone(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.length > 64) {
    return false;
  }
  return SUPPORTED_TIMEZONES.has(trimmed);
}

export function createDormantCron(cronExpr: string, timezone: string): Cron {
  return new Cron(cronExpr.trim(), {
    timezone: timezone.trim(),
    mode: '5-part',
    sloppyRanges: false,
  });
}

export function validateCronExpression(
  cronExpr: string,
  timezone: string,
  now: Date = new Date(),
): { readonly ok: true; readonly nextRuns: Date[] } | { readonly ok: false; readonly message: string } {
  const trimmed = cronExpr.trim();
  if (trimmed === '') {
    return { ok: false, message: 'Ekspresi cron tidak boleh kosong.' };
  }
  const parts = trimmed.match(/\S+/g) ?? [];
  if (parts.length !== 5) {
    return {
      ok: false,
      message: 'Ekspresi cron harus terdiri dari tepat 5 bagian (menit jam tanggal bulan hari).',
    };
  }
  if (!isValidTimezone(timezone)) {
    return { ok: false, message: 'Zona waktu tidak valid.' };
  }

  let cron: Cron;
  try {
    cron = createDormantCron(trimmed, timezone);
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Format ekspresi cron tidak valid.';
    return { ok: false, message: `Ekspresi cron tidak valid: ${detail}` };
  }

  const upcoming = cron.nextRuns(10, now);
  if (upcoming.length === 0) {
    return { ok: false, message: 'Ekspresi cron tidak menghasilkan jadwal di masa depan.' };
  }

  for (let i = 1; i < upcoming.length; i += 1) {
    const prev = upcoming[i - 1];
    const curr = upcoming[i];
    if (prev !== undefined && curr !== undefined && curr.getTime() - prev.getTime() < MIN_CADENCE_MS) {
      return {
        ok: false,
        message: `Jeda antar eksekusi cron minimal ${MIN_CADENCE_MINUTES} menit.`,
      };
    }
  }

  return { ok: true, nextRuns: upcoming };
}

export function validateScheduleInput(
  input: ScheduleInput,
  now: Date = new Date(),
): { readonly ok: true } | { readonly ok: false; readonly message: string } {
  if (!isValidTimezone(input.timezone)) {
    return { ok: false, message: 'Zona waktu tidak valid.' };
  }

  if (input.schedule_type === 'once') {
    if (input.run_at === null) {
      return { ok: false, message: 'Waktu eksekusi wajib diisi untuk jadwal sekali jalan.' };
    }
    if (input.cron_expr !== null || input.interval_minutes !== null) {
      return { ok: false, message: 'Jadwal sekali jalan hanya menerima field run_at.' };
    }
    const target = new Date(input.run_at);
    if (Number.isNaN(target.getTime())) {
      return { ok: false, message: 'Format waktu eksekusi tidak valid.' };
    }
    if (target.getTime() <= now.getTime()) {
      return { ok: false, message: 'Waktu eksekusi harus berada di masa depan.' };
    }
    return { ok: true };
  }

  if (input.schedule_type === 'interval') {
    if (input.interval_minutes === null) {
      return { ok: false, message: 'Interval menit wajib diisi untuk jadwal berkala.' };
    }
    if (input.cron_expr !== null || input.run_at !== null) {
      return { ok: false, message: 'Jadwal interval hanya menerima field interval_minutes.' };
    }
    if (
      !Number.isInteger(input.interval_minutes) ||
      input.interval_minutes < MIN_CADENCE_MINUTES
    ) {
      return {
        ok: false,
        message: `Interval eksekusi minimal ${MIN_CADENCE_MINUTES} menit.`,
      };
    }
    return { ok: true };
  }

  if (input.cron_expr === null) {
    return { ok: false, message: 'Ekspresi cron wajib diisi untuk jadwal cron.' };
  }
  if (input.interval_minutes !== null || input.run_at !== null) {
    return { ok: false, message: 'Jadwal cron hanya menerima field cron_expr.' };
  }

  const cronCheck = validateCronExpression(input.cron_expr, input.timezone, now);
  if (!cronCheck.ok) {
    return { ok: false, message: cronCheck.message };
  }

  return { ok: true };
}

export function computeNextRunAt(input: ScheduleInput, from: Date = new Date()): Date | null {
  if (input.schedule_type === 'once') {
    if (input.run_at === null) {
      return null;
    }
    const target = new Date(input.run_at);
    if (Number.isNaN(target.getTime()) || target.getTime() <= from.getTime()) {
      return null;
    }
    return target;
  }

  if (input.schedule_type === 'interval') {
    if (input.interval_minutes === null || input.interval_minutes < MIN_CADENCE_MINUTES) {
      return null;
    }
    return new Date(from.getTime() + input.interval_minutes * 60 * 1000);
  }

  if (input.cron_expr === null || !isValidTimezone(input.timezone)) {
    return null;
  }

  try {
    const cron = createDormantCron(input.cron_expr, input.timezone);
    return cron.nextRun(from);
  } catch {
    return null;
  }
}

export function previewNextRuns(
  input: ScheduleInput,
  count = DEFAULT_PREVIEW_COUNT,
  from: Date = new Date(),
): string[] {
  const safeCount = Math.min(Math.max(1, Math.trunc(count)), MAX_PREVIEW_COUNT);

  if (input.schedule_type === 'once') {
    const next = computeNextRunAt(input, from);
    return next !== null ? [next.toISOString()] : [];
  }

  if (input.schedule_type === 'interval') {
    if (input.interval_minutes === null || input.interval_minutes < MIN_CADENCE_MINUTES) {
      return [];
    }
    const results: string[] = [];
    let cursor = from.getTime();
    for (let i = 0; i < safeCount; i += 1) {
      cursor += input.interval_minutes * 60 * 1000;
      results.push(new Date(cursor).toISOString());
    }
    return results;
  }

  if (input.cron_expr === null || !isValidTimezone(input.timezone)) {
    return [];
  }

  try {
    const cron = createDormantCron(input.cron_expr, input.timezone);
    return cron.nextRuns(safeCount, from).map((date) => date.toISOString());
  } catch {
    return [];
  }
}
