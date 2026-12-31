import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ClockIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  applyHourDigit,
  applyMinuteDigit,
  padTimeUnit,
  snapMinuteToStep,
  stepHourValue,
  stepMinuteValue,
  type ParsedTime,
} from '@/lib/time-format';
import { cn } from '@/lib/utils';

export type { ParsedTime };

export interface TimePickerProps {
  readonly id?: string;
  readonly hour: number;
  readonly minute: number;
  readonly minuteStep?: number;
  readonly onChange: (next: ParsedTime) => void;
  readonly disabled?: boolean;
}

const HOURS = Array.from({ length: 24 }, (_, index) => index);

export function TimePicker({
  id,
  hour,
  minute,
  minuteStep = 5,
  onChange,
  disabled = false,
}: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const [hourBuffer, setHourBuffer] = useState('');
  const [minuteBuffer, setMinuteBuffer] = useState('');
  const hourRef = useRef<HTMLSpanElement | null>(null);
  const minuteRef = useRef<HTMLSpanElement | null>(null);
  const activeHourBtnRef = useRef<HTMLButtonElement | null>(null);
  const activeMinuteBtnRef = useRef<HTMLButtonElement | null>(null);

  const minutes = useMemo(() => {
    const safeStep = Math.max(1, Math.trunc(minuteStep));
    const list: number[] = [];
    for (let value = 0; value < 60; value += safeStep) {
      list.push(value);
    }
    return list;
  }, [minuteStep]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      activeHourBtnRef.current?.scrollIntoView({ block: 'center' });
      activeMinuteBtnRef.current?.scrollIntoView({ block: 'center' });
    });
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [open]);

  const handleHourKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (disabled) return;
    if (event.key === 'Tab' || event.key === 'Enter') return;
    if (event.key === 'ArrowRight' || event.key === ':') {
      event.preventDefault();
      setHourBuffer('');
      minuteRef.current?.focus();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHourBuffer('');
      onChange({ hour: stepHourValue(hour, 1), minute });
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHourBuffer('');
      onChange({ hour: stepHourValue(hour, -1), minute });
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setHourBuffer('');
      onChange({ hour: 0, minute });
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      setHourBuffer('');
      onChange({ hour: 23, minute });
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      setHourBuffer('');
      onChange({ hour: 0, minute });
      return;
    }
    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      const result = applyHourDigit(hourBuffer, event.key);
      if (result === null) return;
      setHourBuffer(result.nextBuffer);
      onChange({ hour: result.hour, minute });
      if (result.advance) {
        minuteRef.current?.focus();
      }
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
    }
  };

  const handleMinuteKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (disabled) return;
    if (event.key === 'Tab' || event.key === 'Enter') return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setMinuteBuffer('');
      hourRef.current?.focus();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setMinuteBuffer('');
      onChange({ hour, minute: stepMinuteValue(minute, 1, minuteStep) });
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setMinuteBuffer('');
      onChange({ hour, minute: stepMinuteValue(minute, -1, minuteStep) });
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setMinuteBuffer('');
      onChange({ hour, minute: 0 });
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      setMinuteBuffer('');
      onChange({ hour, minute: 60 - Math.max(1, Math.trunc(minuteStep)) });
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      setMinuteBuffer('');
      onChange({ hour, minute: 0 });
      return;
    }
    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      const result = applyMinuteDigit(minuteBuffer, event.key, minuteStep);
      if (result === null) return;
      setMinuteBuffer(result.nextBuffer);
      onChange({ hour, minute: result.minute });
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
    }
  };

  const displayHour = hourBuffer !== '' ? hourBuffer.padStart(2, '0') : padTimeUnit(hour);
  const displayMinute = minuteBuffer !== '' ? minuteBuffer.padStart(2, '0') : padTimeUnit(minute);

  return (
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <div
        role="group"
        aria-label="Waktu eksekusi 24 jam"
        className={cn(
          'flex min-h-11 w-full items-center justify-between rounded-lg border border-input bg-background px-2.5 text-sm transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30 sm:min-h-9',
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-text',
        )}
        onClick={(event) => {
          if (disabled) return;
          if (event.target === event.currentTarget) {
            hourRef.current?.focus();
          }
        }}
      >
        <div className="flex items-center gap-0.5 font-mono tabular-nums">
          <span
            ref={hourRef}
            id={id}
            role="spinbutton"
            tabIndex={disabled ? -1 : 0}
            aria-label="Jam"
            aria-valuemin={0}
            aria-valuemax={23}
            aria-valuenow={hour}
            onBlur={() => setHourBuffer('')}
            onKeyDown={handleHourKeyDown}
            className="min-w-7 rounded-sm px-1 py-0.5 text-center text-foreground outline-none select-none focus:bg-primary focus:text-primary-foreground"
          >
            {displayHour}
          </span>
          <span aria-hidden="true" className="text-muted-foreground select-none">
            :
          </span>
          <span
            ref={minuteRef}
            role="spinbutton"
            tabIndex={disabled ? -1 : 0}
            aria-label="Menit"
            aria-valuemin={0}
            aria-valuemax={59}
            aria-valuenow={minute}
            onBlur={() => setMinuteBuffer('')}
            onKeyDown={handleMinuteKeyDown}
            className="min-w-7 rounded-sm px-1 py-0.5 text-center text-foreground outline-none select-none focus:bg-primary focus:text-primary-foreground"
          >
            {displayMinute}
          </span>
        </div>

        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={disabled}
            aria-label="Pilih jam dan menit"
            className="size-11 cursor-pointer text-muted-foreground hover:text-foreground disabled:cursor-not-allowed sm:size-7"
          >
            <ClockIcon className="size-4" />
          </Button>
        </PopoverTrigger>
      </div>

      <PopoverContent
        side="top"
        align="end"
        sideOffset={6}
        avoidCollisions={false}
        className="w-48 p-2 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none"
      >
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <div className="pb-1 text-center text-[11px] font-medium text-muted-foreground">
              Jam
            </div>
            <div className="flex max-h-48 flex-col gap-0.5 overflow-y-auto pr-1">
              {HOURS.map((value) => {
                const selected = value === hour;
                return (
                  <button
                    key={value}
                    ref={selected ? activeHourBtnRef : null}
                    type="button"
                    onClick={() => onChange({ hour: value, minute })}
                    className={cn(
                      'min-h-11 cursor-pointer rounded-md font-mono text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8',
                      selected
                        ? 'bg-primary font-semibold text-primary-foreground'
                        : 'text-foreground hover:bg-accent hover:text-accent-foreground',
                    )}
                  >
                    {padTimeUnit(value)}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="pb-1 text-center text-[11px] font-medium text-muted-foreground">
              Menit
            </div>
            <div className="flex max-h-48 flex-col gap-0.5 overflow-y-auto pr-1">
              {minutes.map((value) => {
                const selected = value === snapMinuteToStep(minute, minuteStep);
                return (
                  <button
                    key={value}
                    ref={selected ? activeMinuteBtnRef : null}
                    type="button"
                    onClick={() => {
                      onChange({ hour, minute: value });
                      setOpen(false);
                    }}
                    className={cn(
                      'min-h-11 cursor-pointer rounded-md font-mono text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8',
                      selected
                        ? 'bg-primary font-semibold text-primary-foreground'
                        : 'text-foreground hover:bg-accent hover:text-accent-foreground',
                    )}
                  >
                    {padTimeUnit(value)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
