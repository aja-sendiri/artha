export function getLocalDayKey(date: Date, timeZone?: string): string {
  if (timeZone !== undefined && timeZone.trim() !== '') {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timeZone.trim(),
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const year = parts.find((part) => part.type === 'year')?.value;
      const month = parts.find((part) => part.type === 'month')?.value;
      const day = parts.find((part) => part.type === 'day')?.value;
      if (year !== undefined && month !== undefined && day !== undefined) {
        return `${year}-${month}-${day}`;
      }
    } catch {
    }
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateGroupLabel(date: Date, timeZone?: string): string {
  if (timeZone !== undefined && timeZone.trim() !== '') {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        timeZone: timeZone.trim(),
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(date);
    } catch {
    }
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function getDateGroupLabel(
  isoDate: string,
  now: Date = new Date(),
  timeZone?: string,
): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return 'Sebelumnya';
  }
  const todayKey = getLocalDayKey(now, timeZone);
  const targetKey = getLocalDayKey(parsed, timeZone);
  if (targetKey === todayKey) {
    return 'Hari Ini';
  }
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (targetKey === getLocalDayKey(yesterday, timeZone)) {
    return 'Kemarin';
  }
  return formatDateGroupLabel(parsed, timeZone);
}

export function getDateGroupSortTime(label: string, isoDate: string): number {
  if (label === 'Hari Ini') return Number.MAX_SAFE_INTEGER;
  if (label === 'Kemarin') return Number.MAX_SAFE_INTEGER - 1;
  const parsedTime = Date.parse(isoDate);
  return Number.isNaN(parsedTime) ? -1 : parsedTime;
}
