import { getDateGroupLabel, getDateGroupSortTime } from '@/lib/date-groups';
import type {
  ScheduledTaskResource,
  ScheduledTaskRunResource,
  ScheduledTaskRunStatus,
  ScheduledTaskStatus,
  ScheduledTaskTriggerType,
} from '@/features/scheduled-tasks/types/schema';

export interface GroupedTaskRuns {
  readonly label: string;
  readonly items: readonly ScheduledTaskRunResource[];
}

export function detectClientTimezone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && resolved.trim() !== '') {
      return resolved.trim();
    }
  } catch {
  }
  return 'Asia/Jakarta';
}

export type SchedulePresetKey =
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'monthly'
  | 'interval'
  | 'once'
  | 'custom_cron';

export interface SchedulePresetOption {
  readonly key: SchedulePresetKey;
  readonly label: string;
  readonly description: string;
}

export const SCHEDULE_PRESET_OPTIONS: readonly SchedulePresetOption[] = [
  { key: 'daily', label: 'Harian', description: 'Setiap hari pada jam yang dipilih.' },
  { key: 'weekdays', label: 'Hari kerja', description: 'Senin sampai Jumat pada jam yang dipilih.' },
  { key: 'weekly', label: 'Mingguan', description: 'Satu kali setiap minggu pada hari pilihan.' },
  { key: 'monthly', label: 'Bulanan', description: 'Satu kali setiap bulan pada tanggal pilihan.' },
  { key: 'interval', label: 'Interval jam', description: 'Ulangi berkala minimal tiap 1 jam.' },
  { key: 'once', label: 'Sekali jalan', description: 'Jalankan tepat satu kali di masa depan.' },
  { key: 'custom_cron', label: 'Cron kustom', description: 'Ekspresi 5 bagian (menit jam tgl bln hari).' },
];

export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Jakarta', label: 'WIB (Asia/Jakarta)' },
  { value: 'Asia/Makassar', label: 'WITA (Asia/Makassar)' },
  { value: 'Asia/Jayapura', label: 'WIT (Asia/Jayapura)' },
  { value: 'UTC', label: 'UTC' },
] as const;

export const WEEKDAY_OPTIONS = [
  { value: 1, label: 'Senin' },
  { value: 2, label: 'Selasa' },
  { value: 3, label: 'Rabu' },
  { value: 4, label: 'Kamis' },
  { value: 5, label: 'Jumat' },
  { value: 6, label: 'Sabtu' },
  { value: 0, label: 'Minggu' },
] as const;

export function getTimezoneShortLabel(timezone: string): string {
  if (timezone === 'Asia/Jakarta') return 'WIB';
  if (timezone === 'Asia/Makassar') return 'WITA';
  if (timezone === 'Asia/Jayapura') return 'WIT';
  return timezone;
}

export interface CronClockParts {
  readonly minute: number;
  readonly hour: number;
  readonly dayOfMonth: number;
  readonly weekday: number;
}

function parseBoundedInt(raw: string | undefined, min: number, max: number, fallback: number): number {
  if (raw === undefined || !/^\d+$/.test(raw)) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function parseCronClockParts(cronExpr: string | null): CronClockParts {
  const exprParts = (cronExpr ?? '').trim().split(/\s+/);
  return {
    minute: parseBoundedInt(exprParts[0], 0, 59, 0),
    hour: parseBoundedInt(exprParts[1], 0, 23, 8),
    dayOfMonth: parseBoundedInt(exprParts[2], 1, 28, 1),
    weekday: parseBoundedInt(exprParts[4], 0, 6, 1),
  };
}

export function buildPresetCronExpr(params: {
  readonly preset: SchedulePresetKey;
  readonly hour: number;
  readonly minute: number;
  readonly weekday: number;
  readonly dayOfMonth: number;
  readonly customCron: string;
}): string {
  const safeHour = Math.min(Math.max(0, Math.trunc(params.hour)), 23);
  const safeMinute = Math.min(Math.max(0, Math.trunc(params.minute)), 59);
  const safeWeekday = Math.min(Math.max(0, Math.trunc(params.weekday)), 6);
  const safeDay = Math.min(Math.max(1, Math.trunc(params.dayOfMonth)), 28);

  if (params.preset === 'daily') return `${safeMinute} ${safeHour} * * *`;
  if (params.preset === 'weekdays') return `${safeMinute} ${safeHour} * * 1-5`;
  if (params.preset === 'weekly') return `${safeMinute} ${safeHour} * * ${safeWeekday}`;
  if (params.preset === 'monthly') return `${safeMinute} ${safeHour} ${safeDay} * *`;
  return params.customCron.trim();
}

export function formatTimePart(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatScheduleSummary(task: Pick<
  ScheduledTaskResource,
  'schedule_type' | 'cron_expr' | 'interval_minutes' | 'run_at' | 'timezone'
>): string {
  if (task.schedule_type === 'once') {
    if (task.run_at === null) return 'Sekali jalan';
    return `Sekali, ${formatRunDateTime(task.run_at, task.timezone)}`;
  }

  if (task.schedule_type === 'interval') {
    const mins = task.interval_minutes ?? 60;
    if (mins % 60 === 0) {
      const hours = mins / 60;
      return `Setiap ${hours} jam`;
    }
    return `Setiap ${mins} menit`;
  }

  const expr = (task.cron_expr ?? '').trim();
  const match = /^(\d{1,2})\s+(\d{1,2})\s+(\*|\d{1,2})\s+\*\s+(\*|1-5|\d)$/.exec(expr);
  if (match !== null) {
    const min = Number(match[1]);
    const hr = Number(match[2]);
    const dom = match[3];
    const dow = match[4];
    const timeStr = `${formatTimePart(hr)}:${formatTimePart(min)}`;
    if (dom === '*' && dow === '*') return `Harian, ${timeStr}`;
    if (dom === '*' && dow === '1-5') return `Sen-Jum, ${timeStr}`;
    if (dom === '*' && dow !== undefined) {
      const dayLabel = WEEKDAY_OPTIONS.find((item) => item.value === Number(dow))?.label ?? 'Mingguan';
      return `Setiap ${dayLabel}, ${timeStr}`;
    }
    if (dow === '*' && dom !== undefined) {
      return `Tgl ${dom} tiap bulan, ${timeStr}`;
    }
  }

  return expr;
}

export function formatRunDateTime(isoString: string | null, timezone: string): string {
  if (isoString === null) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Waktu tidak valid';
  try {
    const datePart = new Intl.DateTimeFormat('id-ID', {
      timeZone: timezone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
    const timePart = new Intl.DateTimeFormat('id-ID', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(date)
      .replace('.', ':');
    return `${datePart}, ${timePart}`;
  } catch {
    return date.toLocaleString('id-ID');
  }
}

export function groupRunsByDate(
  runs: readonly ScheduledTaskRunResource[],
  now: Date = new Date(),
  timeZone?: string,
): readonly GroupedTaskRuns[] {
  const buckets = new Map<
    string,
    { label: string; items: ScheduledTaskRunResource[]; sortTime: number }
  >();

  for (const run of runs) {
    const iso = run.started_at ?? run.scheduled_for ?? run.created_at;
    const label = getDateGroupLabel(iso, now, timeZone);
    const sortTime = getDateGroupSortTime(label, iso);
    const existing = buckets.get(label);
    if (existing !== undefined) {
      existing.items.push(run);
      if (sortTime > existing.sortTime) existing.sortTime = sortTime;
    } else {
      buckets.set(label, { label, items: [run], sortTime });
    }
  }

  return Array.from(buckets.values())
    .sort((left, right) => right.sortTime - left.sortTime)
    .map(({ label, items }) => ({ label, items }));
}

export function formatDateTimeInZone(isoString: string | null, timezone: string): string {
  if (isoString === null) return 'Belum dijadwalkan';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Waktu tidak valid';
  try {
    const formatted = new Intl.DateTimeFormat('id-ID', {
      timeZone: timezone,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
    return `${formatted} ${getTimezoneShortLabel(timezone)}`;
  } catch {
    return date.toLocaleString('id-ID');
  }
}

export function getTaskStatusMeta(status: ScheduledTaskStatus): {
  readonly label: string;
  readonly variant: 'default' | 'secondary' | 'outline' | 'destructive';
} {
  if (status === 'active') return { label: 'Aktif', variant: 'default' };
  if (status === 'paused') return { label: 'Dijeda', variant: 'secondary' };
  if (status === 'completed') return { label: 'Selesai', variant: 'outline' };
  return { label: 'Perlu Perhatian', variant: 'destructive' };
}

export function getRunStatusMeta(status: ScheduledTaskRunStatus): {
  readonly label: string;
  readonly className: string;
} {
  if (status === 'queued') {
    return { label: 'Antrean', className: 'bg-muted text-muted-foreground border-border' };
  }
  if (status === 'running') {
    return { label: 'Berjalan', className: 'bg-primary/10 text-primary border-primary/20' };
  }
  if (status === 'completed') {
    return { label: 'Selesai', className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20' };
  }
  if (status === 'failed') {
    return { label: 'Gagal', className: 'bg-destructive/10 text-destructive border-destructive/20' };
  }
  if (status === 'skipped') {
    return { label: 'Dilewati', className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20' };
  }
  return { label: 'Dibatalkan', className: 'bg-muted text-muted-foreground border-border' };
}

export function getTriggerTypeLabel(trigger: ScheduledTaskTriggerType): string {
  if (trigger === 'scheduled') return 'Terjadwal';
  if (trigger === 'run_now') return 'Manual';
  return 'Coba ulang';
}

export function getTaskModeLabel(mode: 'plan' | 'manual'): string {
  return mode === 'plan' ? 'Mode Rencana' : 'Mode Manual';
}

export function buildConversationLink(conversationId: string): string {
  return `/chat?c=${encodeURIComponent(conversationId)}`;
}

export function countTasksByStatus(items: readonly ScheduledTaskResource[]) {
  let active = 0;
  let paused = 0;
  let completed = 0;
  let error = 0;
  for (const item of items) {
    if (item.status === 'active') active += 1;
    else if (item.status === 'paused') paused += 1;
    else if (item.status === 'completed') completed += 1;
    else error += 1;
  }
  return {
    all: items.length,
    active,
    paused,
    completed,
    error,
  };
}
