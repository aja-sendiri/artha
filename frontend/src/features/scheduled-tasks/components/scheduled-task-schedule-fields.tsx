import { FieldLabel } from '@/components/custom/field-label';
import { TimePicker } from '@/components/custom/time-picker';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MIN_INTERVAL_MINUTES } from '@/features/scheduled-tasks/types/schema';
import {
  SCHEDULE_PRESET_OPTIONS,
  WEEKDAY_OPTIONS,
  type SchedulePresetKey,
} from '@/features/scheduled-tasks/utils/schedule-presets';

export interface ScheduledTaskScheduleFieldsProps {
  readonly preset: SchedulePresetKey;
  readonly onPresetChange: (value: SchedulePresetKey) => void;
  readonly hour: number;
  readonly minute: number;
  readonly onTimeChange: (next: { readonly hour: number; readonly minute: number }) => void;
  readonly weekday: number;
  readonly onWeekdayChange: (value: number) => void;
  readonly dayOfMonth: number;
  readonly onDayOfMonthChange: (value: number) => void;
  readonly intervalMinutes: number;
  readonly onIntervalMinutesChange: (value: number) => void;
  readonly runAtLocal: string;
  readonly onRunAtLocalChange: (value: string) => void;
  readonly customCron: string;
  readonly onCustomCronChange: (value: string) => void;
}

export function ScheduledTaskScheduleFields({
  preset,
  onPresetChange,
  hour,
  minute,
  onTimeChange,
  weekday,
  onWeekdayChange,
  dayOfMonth,
  onDayOfMonthChange,
  intervalMinutes,
  onIntervalMinutesChange,
  runAtLocal,
  onRunAtLocalChange,
  customCron,
  onCustomCronChange,
}: ScheduledTaskScheduleFieldsProps) {
  const showClockFields =
    preset === 'daily' || preset === 'weekdays' || preset === 'weekly' || preset === 'monthly';

  return (
    <div className="space-y-4">
      <div className={showClockFields ? 'grid gap-3 sm:grid-cols-2' : 'space-y-1.5'}>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="task-frequency" required>
            Frekuensi
          </FieldLabel>
          <Select value={preset} onValueChange={(v) => onPresetChange(v as SchedulePresetKey)}>
            <SelectTrigger id="task-frequency" className="min-h-11 w-full cursor-pointer sm:min-h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SCHEDULE_PRESET_OPTIONS.map((option) => (
                <SelectItem key={option.key} value={option.key}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {showClockFields && (
          <div className="space-y-1.5">
            <FieldLabel htmlFor="task-time" required>
              Waktu (24 jam)
            </FieldLabel>
            <TimePicker
              id="task-time"
              hour={hour}
              minute={minute}
              minuteStep={5}
              onChange={onTimeChange}
            />
          </div>
        )}
      </div>

      {preset === 'weekly' && (
        <div className="space-y-1.5">
          <FieldLabel htmlFor="task-weekday" required>
            Hari
          </FieldLabel>
          <Select value={String(weekday)} onValueChange={(v) => onWeekdayChange(Number(v))}>
            <SelectTrigger id="task-weekday" className="min-h-11 w-full cursor-pointer sm:min-h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WEEKDAY_OPTIONS.map((d) => (
                <SelectItem key={d.value} value={String(d.value)}>
                  {d.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {preset === 'monthly' && (
        <div className="space-y-1.5">
          <FieldLabel htmlFor="task-dom" required>
            Tanggal (1-28)
          </FieldLabel>
          <Input
            id="task-dom"
            type="number"
            min={1}
            max={28}
            value={dayOfMonth}
            onChange={(e) => onDayOfMonthChange(Number(e.target.value))}
            className="min-h-11 sm:min-h-9"
          />
        </div>
      )}

      {preset === 'interval' && (
        <div className="space-y-1.5">
          <FieldLabel htmlFor="task-interval" required>
            Interval (menit, minimal 60)
          </FieldLabel>
          <Input
            id="task-interval"
            type="number"
            min={MIN_INTERVAL_MINUTES}
            step={30}
            value={intervalMinutes}
            onChange={(e) => onIntervalMinutesChange(Number(e.target.value))}
            className="min-h-11 sm:min-h-9"
          />
        </div>
      )}

      {preset === 'once' && (
        <div className="space-y-1.5">
          <FieldLabel htmlFor="task-run-at" required>
            Tanggal & waktu eksekusi
          </FieldLabel>
          <Input
            id="task-run-at"
            type="datetime-local"
            value={runAtLocal}
            onChange={(e) => onRunAtLocalChange(e.target.value)}
            className="min-h-11 sm:min-h-9"
          />
        </div>
      )}

      {preset === 'custom_cron' && (
        <div className="space-y-1.5">
          <FieldLabel htmlFor="task-cron" required>
            Ekspresi cron (5 bagian)
          </FieldLabel>
          <Input
            id="task-cron"
            value={customCron}
            onChange={(e) => onCustomCronChange(e.target.value)}
            placeholder="0 8 * * 1-5"
            className="min-h-11 font-mono sm:min-h-9"
          />
        </div>
      )}
    </div>
  );
}
