export interface ParsedTime {
  readonly hour: number;
  readonly minute: number;
}

export function padTimeUnit(value: number): string {
  return String(Math.max(0, Math.trunc(value))).padStart(2, '0');
}

export function formatTimeValue(hour: number, minute: number): string {
  return `${padTimeUnit(hour)}:${padTimeUnit(minute)}`;
}

export function snapMinuteToStep(minute: number, step = 5): number {
  const safeStep = Math.max(1, Math.trunc(step));
  const clamped = Math.min(59, Math.max(0, Math.trunc(minute)));
  const snapped = Math.round(clamped / safeStep) * safeStep;
  return snapped >= 60 ? 60 - safeStep : snapped;
}

export function stepHourValue(hour: number, delta: number): number {
  return ((Math.trunc(hour) + delta) % 24 + 24) % 24;
}

export function stepMinuteValue(minute: number, deltaSteps: number, step = 5): number {
  const safeStep = Math.max(1, Math.trunc(step));
  const base = snapMinuteToStep(minute, safeStep);
  return ((base + deltaSteps * safeStep) % 60 + 60) % 60;
}

export function applyHourDigit(
  buffer: string,
  digit: string,
): { readonly hour: number; readonly nextBuffer: string; readonly advance: boolean } | null {
  if (!/^\d$/.test(digit)) return null;
  const num = Number(digit);
  if (buffer === '') {
    if (num >= 3) {
      return { hour: num, nextBuffer: '', advance: true };
    }
    return { hour: num, nextBuffer: digit, advance: false };
  }
  const combined = Number(`${buffer}${digit}`);
  if (combined <= 23) {
    return { hour: combined, nextBuffer: '', advance: true };
  }
  if (num >= 3) {
    return { hour: num, nextBuffer: '', advance: true };
  }
  return { hour: num, nextBuffer: digit, advance: false };
}

export function applyMinuteDigit(
  buffer: string,
  digit: string,
  minuteStep = 5,
): { readonly minute: number; readonly nextBuffer: string; readonly complete: boolean } | null {
  if (!/^\d$/.test(digit)) return null;
  const num = Number(digit);
  if (buffer === '') {
    if (num >= 6) {
      return { minute: snapMinuteToStep(num, minuteStep), nextBuffer: '', complete: true };
    }
    return { minute: num, nextBuffer: digit, complete: false };
  }
  const combined = Number(`${buffer}${digit}`);
  if (combined <= 59) {
    return { minute: snapMinuteToStep(combined, minuteStep), nextBuffer: '', complete: true };
  }
  return { minute: snapMinuteToStep(num, minuteStep), nextBuffer: '', complete: true };
}

export function parseTimeInput(raw: string, minuteStep = 5): ParsedTime | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;

  const colonMatch = /^(\d{1,2})\s*[:.]\s*(\d{1,2})$/.exec(trimmed);
  if (colonMatch !== null) {
    const hour = Number(colonMatch[1]);
    const minute = Number(colonMatch[2]);
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return { hour, minute: snapMinuteToStep(minute, minuteStep) };
    }
    return null;
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 1 || digits.length === 2) {
    const hour = Number(digits);
    if (hour >= 0 && hour <= 23) return { hour, minute: 0 };
    return null;
  }
  if (digits.length === 3) {
    const hour = Number(digits.slice(0, 1));
    const minute = Number(digits.slice(1));
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return { hour, minute: snapMinuteToStep(minute, minuteStep) };
    }
    return null;
  }
  if (digits.length === 4) {
    const hour = Number(digits.slice(0, 2));
    const minute = Number(digits.slice(2));
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return { hour, minute: snapMinuteToStep(minute, minuteStep) };
    }
    return null;
  }

  return null;
}
