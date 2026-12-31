import { CalendarIcon, MapPinIcon } from 'lucide-react';
import { DetailGrid, DetailItem } from '@/components/custom/detail-item';
import { Badge } from '@/components/ui/badge';
import type { ActionDraft } from '@/features/approvals/types/schema';

function readText(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function formatDateTimeWib(raw: string, timeZone: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return raw;
  }
  let resolvedZone = timeZone;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: resolvedZone,
    });
  } catch {
    resolvedZone = 'Asia/Jakarta';
    formatter = new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: resolvedZone,
    });
  }
  const formatted = formatter.format(date);
  return resolvedZone === 'Asia/Jakarta' ? `${formatted} WIB` : `${formatted} (${resolvedZone})`;
}

function formatAllDayDate(raw: string): string {
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return raw;
  }
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(date);
}

export function ApprovalGoogleCalendarPreview({ draft }: { readonly draft: ActionDraft }) {
  const payload = draft.payload ?? {};
  const summary = readText(payload, 'summary');
  const description = readText(payload, 'description');
  const location = readText(payload, 'location');
  const calendarId = readText(payload, 'calendar_id') ?? 'primary';
  const eventId = readText(payload, 'event_id');
  const timeZone = readText(payload, 'time_zone') ?? 'Asia/Jakarta';
  const startDateTime = readText(payload, 'start_date_time');
  const endDateTime = readText(payload, 'end_date_time');
  const startDate = readText(payload, 'start_date');
  const endDate = readText(payload, 'end_date');

  const isUpdate = draft.action_type === 'google_calendar_event_update';
  const startDisplay =
    startDateTime !== null
      ? formatDateTimeWib(startDateTime, timeZone)
      : startDate !== null
        ? `${formatAllDayDate(startDate)} (seharian)`
        : null;
  const endDisplay =
    endDateTime !== null
      ? formatDateTimeWib(endDateTime, timeZone)
      : endDate !== null
        ? formatAllDayDate(endDate)
        : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">Wajib persetujuan manual</Badge>
        <Badge variant="secondary">Tanpa undangan otomatis</Badge>
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
        <div className="flex items-start gap-2">
          <CalendarIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              {isUpdate ? 'Pembaruan jadwal Google Calendar' : 'Jadwal baru Google Calendar'}
            </p>
            <p className="text-sm font-medium text-foreground">
              {summary ?? (eventId !== null ? `Event ${eventId.slice(0, 12)}` : draft.title)}
            </p>
          </div>
        </div>

        <DetailGrid>
          {startDisplay !== null ? <DetailItem label="Mulai" value={startDisplay} /> : null}
          {endDisplay !== null ? <DetailItem label="Selesai" value={endDisplay} /> : null}
          <DetailItem
            label="Kalender"
            value={calendarId === 'primary' ? 'Kalender utama' : calendarId}
          />
          <DetailItem label="Zona waktu" value={timeZone} />
        </DetailGrid>

        {location !== null ? (
          <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <MapPinIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{location}</span>
          </div>
        ) : null}

        {description !== null ? (
          <div className="border-t border-border/70 pt-2 text-sm leading-relaxed text-foreground whitespace-pre-wrap break-words">
            {description}
          </div>
        ) : null}
      </div>
    </div>
  );
}
