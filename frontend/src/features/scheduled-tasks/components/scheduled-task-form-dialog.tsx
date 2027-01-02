import { useMemo, useState, type FormEvent } from 'react';
import { FieldLabel } from '@/components/custom/field-label';
import { SkillTagInput, type SkillTagOption } from '@/components/custom/skill-tag-input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ScheduledTaskScheduleFields } from '@/features/scheduled-tasks/components/scheduled-task-schedule-fields';
import {
  MAX_SKILLS_PER_TASK,
  MAX_TASK_DESCRIPTION_CHARS,
  MAX_TASK_NAME_CHARS,
  MAX_TASK_PROMPT_CHARS,
  MIN_INTERVAL_MINUTES,
  type CreateScheduledTaskPayload,
  type ScheduledTaskResource,
  type ScheduleType,
} from '@/features/scheduled-tasks/types/schema';
import {
  buildPresetCronExpr,
  detectClientTimezone,
  parseCronClockParts,
  type SchedulePresetKey,
} from '@/features/scheduled-tasks/utils/schedule-presets';
import type { SkillResource } from '@/features/skills';

export interface ScheduledTaskFormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly editingTask: ScheduledTaskResource | null;
  readonly skills: readonly SkillResource[];
  readonly isSubmitting: boolean;
  readonly onSubmit: (payload: CreateScheduledTaskPayload) => Promise<void>;
}

function inferPreset(task: ScheduledTaskResource | null): SchedulePresetKey {
  if (task === null) return 'daily';
  if (task.schedule_type === 'once') return 'once';
  if (task.schedule_type === 'interval') return 'interval';
  const expr = (task.cron_expr ?? '').trim();
  if (/^\d{1,2}\s+\d{1,2}\s+\*\s+\*\s+\*$/.test(expr)) return 'daily';
  if (/^\d{1,2}\s+\d{1,2}\s+\*\s+\*\s+1-5$/.test(expr)) return 'weekdays';
  if (/^\d{1,2}\s+\d{1,2}\s+\*\s+\*\s+\d$/.test(expr)) return 'weekly';
  if (/^\d{1,2}\s+\d{1,2}\s+\d{1,2}\s+\*\s+\*$/.test(expr)) return 'monthly';
  return 'custom_cron';
}

function toLocalDateTimeInputValue(iso: string | null): string {
  const base = iso !== null ? new Date(iso) : new Date(Date.now() + 2 * 60 * 60 * 1000);
  if (Number.isNaN(base.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}T${pad(base.getHours())}:${pad(base.getMinutes())}`;
}

function getInitialSkillIds(task: ScheduledTaskResource | null): string[] {
  if (task === null) return [];
  if (task.skill_ids.length > 0) return [...task.skill_ids];
  return task.skill_id !== null ? [task.skill_id] : [];
}

export function ScheduledTaskFormDialog({
  open,
  onOpenChange,
  editingTask,
  skills,
  isSubmitting,
  onSubmit,
}: ScheduledTaskFormDialogProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [prompt, setPrompt] = useState('');
  const [skillIds, setSkillIds] = useState<string[]>([]);
  const [preset, setPreset] = useState<SchedulePresetKey>('daily');
  const [hour, setHour] = useState(8);
  const [minute, setMinute] = useState(0);
  const [weekday, setWeekday] = useState(1);
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [intervalMinutes, setIntervalMinutes] = useState(120);
  const [customCron, setCustomCron] = useState('0 8 * * *');
  const [runAtLocal, setRunAtLocal] = useState(toLocalDateTimeInputValue(null));
  const [notifyEnabled, setNotifyEnabled] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const syncKey = open ? `${editingTask?.id ?? 'new'}:open` : 'closed';
  const [lastSyncKey, setLastSyncKey] = useState<string>('closed');

  if (lastSyncKey !== syncKey) {
    setLastSyncKey(syncKey);
    if (open) {
      setName(editingTask?.name ?? '');
      setDescription(editingTask?.description ?? '');
      setPrompt(editingTask?.prompt ?? '');
      setSkillIds(getInitialSkillIds(editingTask));
      setPreset(inferPreset(editingTask));
      const clockParts = parseCronClockParts(editingTask?.cron_expr ?? null);
      setMinute(clockParts.minute);
      setHour(clockParts.hour);
      setDayOfMonth(clockParts.dayOfMonth);
      setWeekday(clockParts.weekday);
      setCustomCron(editingTask?.cron_expr ?? '0 8 * * *');
      setIntervalMinutes(editingTask?.interval_minutes ?? 120);
      setRunAtLocal(toLocalDateTimeInputValue(editingTask?.run_at ?? null));
      setNotifyEnabled(
        editingTask !== null
          ? editingTask.notify_on_complete || editingTask.notify_on_failure
          : true,
      );
      setFormError(null);
    }
  }

  const activeSkillOptions = useMemo<readonly SkillTagOption[]>(
    () =>
      skills
        .filter((skill) => skill.is_enabled)
        .map((skill) => ({
          value: skill.id,
          label: skill.name,
          slug: skill.slug,
          description: skill.description,
        })),
    [skills],
  );

  const allSkillOptions = useMemo<readonly SkillTagOption[]>(
    () =>
      skills.map((skill) => ({
        value: skill.id,
        label: skill.name,
        slug: skill.slug,
        description: skill.description,
      })),
    [skills],
  );

  const buildSchedulePayload = (): {
    readonly schedule_type: ScheduleType;
    readonly cron_expr: string | null;
    readonly interval_minutes: number | null;
    readonly run_at: string | null;
  } => {
    if (preset === 'once') {
      const parsed = new Date(runAtLocal);
      return {
        schedule_type: 'once',
        cron_expr: null,
        interval_minutes: null,
        run_at: Number.isNaN(parsed.getTime()) ? null : parsed.toISOString(),
      };
    }
    if (preset === 'interval') {
      return {
        schedule_type: 'interval',
        cron_expr: null,
        interval_minutes: Number.isFinite(intervalMinutes) ? Math.trunc(intervalMinutes) : 60,
        run_at: null,
      };
    }
    return {
      schedule_type: 'cron',
      cron_expr: buildPresetCronExpr({ preset, hour, minute, weekday, dayOfMonth, customCron }),
      interval_minutes: null,
      run_at: null,
    };
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (name.trim().length < 2) {
      setFormError('Nama jadwal minimal 2 karakter.');
      return;
    }
    if (prompt.trim() === '') {
      setFormError('Instruksi tugas tidak boleh kosong.');
      return;
    }
    const schedule = buildSchedulePayload();
    if (
      schedule.schedule_type === 'interval' &&
      (schedule.interval_minutes ?? 0) < MIN_INTERVAL_MINUTES
    ) {
      setFormError(`Interval minimal ${MIN_INTERVAL_MINUTES} menit.`);
      return;
    }
    if (schedule.schedule_type === 'once' && schedule.run_at === null) {
      setFormError('Pilih tanggal dan jam eksekusi yang valid.');
      return;
    }
    if (
      schedule.schedule_type === 'cron' &&
      (schedule.cron_expr?.trim().split(/\s+/).length ?? 0) !== 5
    ) {
      setFormError('Ekspresi cron harus terdiri dari 5 bagian.');
      return;
    }

    try {
      await onSubmit({
        skill_id: skillIds[0] ?? null,
        skill_ids: skillIds,
        name: name.trim(),
        description: description.trim(),
        prompt: prompt.trim(),
        mode: editingTask?.mode ?? 'manual',
        ...schedule,
        timezone: detectClientTimezone(),
        max_failures: editingTask?.max_failures ?? 3,
        notify_on_complete: notifyEnabled,
        notify_on_failure: notifyEnabled,
      });
      onOpenChange(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan jadwal.');
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isSubmitting) return;
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="shrink-0 px-5 pt-5 pb-2 pr-12">
          <DialogTitle>{editingTask !== null ? 'Edit Jadwal' : 'Jadwal Baru'}</DialogTitle>
          <DialogDescription>
            Tentukan instruksi dan waktu eksekusi agen AI.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-2">
            {formError !== null && (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <FieldLabel htmlFor="task-name" required>
                Nama jadwal
              </FieldLabel>
              <Input
                id="task-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={MAX_TASK_NAME_CHARS}
                placeholder="Mis. Rekap stok menipis pagi"
                className="min-h-11 sm:min-h-9"
                required
              />
            </div>

            <div className="space-y-1.5">
              <FieldLabel htmlFor="task-desc">
                Deskripsi
              </FieldLabel>
              <Input
                id="task-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={MAX_TASK_DESCRIPTION_CHARS}
                placeholder="Catatan singkat tujuan jadwal ini"
                className="min-h-11 sm:min-h-9"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="task-prompt" required>
                  Instruksi untuk AI
                </FieldLabel>
                <span className="text-xs text-muted-foreground">
                  {prompt.length}/{MAX_TASK_PROMPT_CHARS}
                </span>
              </div>
              <Textarea
                id="task-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={MAX_TASK_PROMPT_CHARS}
                rows={4}
                placeholder="Contoh: Periksa produk yang stoknya di bawah ambang minimum, lalu buat draf rekomendasi restock untuk saya tinjau."
                required
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="task-skills">
                  Skills
                </FieldLabel>
                <span className="text-xs text-muted-foreground">
                  Maks. {MAX_SKILLS_PER_TASK} skill
                </span>
              </div>
              <SkillTagInput
                id="task-skills"
                options={activeSkillOptions}
                labelLookup={allSkillOptions}
                selectedValues={skillIds}
                onChange={setSkillIds}
                maxSelected={MAX_SKILLS_PER_TASK}
              />
            </div>

            <ScheduledTaskScheduleFields
              preset={preset}
              onPresetChange={setPreset}
              hour={hour}
              minute={minute}
              onTimeChange={({ hour: nextHour, minute: nextMinute }) => {
                setHour(nextHour);
                setMinute(nextMinute);
              }}
              weekday={weekday}
              onWeekdayChange={setWeekday}
              dayOfMonth={dayOfMonth}
              onDayOfMonthChange={setDayOfMonth}
              intervalMinutes={intervalMinutes}
              onIntervalMinutesChange={setIntervalMinutes}
              runAtLocal={runAtLocal}
              onRunAtLocalChange={setRunAtLocal}
              customCron={customCron}
              onCustomCronChange={setCustomCron}
            />

            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
              <span>Notifikasi</span>
              <Switch checked={notifyEnabled} onCheckedChange={setNotifyEnabled} />
            </label>
          </div>

          <DialogFooter className="mx-0 mb-0 shrink-0 border-0 bg-transparent px-5 pt-3 pb-5 sm:mx-0 sm:mb-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-11 cursor-pointer sm:min-h-9"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
            >
              {isSubmitting ? 'Menyimpan...' : editingTask !== null ? 'Simpan perubahan' : 'Buat jadwal'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
