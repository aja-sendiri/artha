import { CopyIcon, ExternalLinkIcon, RefreshCwIcon, SendIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { GoogleCalendarListItem } from '@/features/settings/api/google-calendar-api';
import type {
  TelegramLinkUrlResult,
  TelegramStatus,
} from '@/features/settings/api/telegram-api';
import type { IntegrationConnectionState } from '@/features/settings/components/integrations/integration-card';
import { FieldLabel } from '@/components/custom/field-label';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

export interface CalendarConnectorControlsProps {
  readonly state: IntegrationConnectionState;
  readonly defaultCalendarId: string;
  readonly calendars: readonly GoogleCalendarListItem[];
  readonly calendarsLoading: boolean;
  readonly busy: boolean;
  readonly onChangeDefaultCalendar: (calendarId: string) => void;
  readonly onRefreshCalendars: () => void;
}

export function CalendarConnectorControls({
  state,
  defaultCalendarId,
  calendars,
  calendarsLoading,
  busy,
  onChangeDefaultCalendar,
  onRefreshCalendars,
}: CalendarConnectorControlsProps) {
  if (state !== 'connected') {
    return null;
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-muted/25 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor="google-calendar-default-select">
          Kalender utama
        </FieldLabel>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={calendarsLoading || busy}
          onClick={onRefreshCalendars}
          className="min-h-11 cursor-pointer gap-1.5 px-2 text-xs disabled:cursor-not-allowed sm:min-h-8"
        >
          <RefreshCwIcon className="size-3.5" aria-hidden="true" />
          Muat daftar
        </Button>
      </div>
      <Select
        value={defaultCalendarId}
        disabled={busy || calendarsLoading}
        onValueChange={onChangeDefaultCalendar}
      >
        <SelectTrigger
          id="google-calendar-default-select"
          className="min-h-11 w-full cursor-pointer sm:min-h-9"
        >
          <SelectValue placeholder="Pilih kalender default" />
        </SelectTrigger>
        <SelectContent>
          {calendars.length === 0 ? (
            <SelectItem value={defaultCalendarId}>
              {defaultCalendarId === 'primary' ? 'Kalender utama (primary)' : defaultCalendarId}
            </SelectItem>
          ) : (
            calendars.map((calendar) => (
              <SelectItem key={calendar.id} value={calendar.id}>
                {calendar.summary}
                {calendar.primary ? ' (Utama)' : ''}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Setiap event baru atau perubahan jadwal selalu menunggu persetujuan manual dan memakai zona waktu Asia/Jakarta tanpa mengirim undangan otomatis.
      </p>
    </section>
  );
}

export interface TelegramConnectorControlsProps {
  readonly status: TelegramStatus | null;
  readonly state: IntegrationConnectionState;
  readonly configured: boolean;
  readonly linkResult: TelegramLinkUrlResult | null;
  readonly busy: boolean;
  readonly onCreateLink: () => void;
  readonly onRefreshStatus: () => void;
  readonly onToggleNotifications: (enabled: boolean) => void;
}

function formatExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function TelegramConnectorControls({
  status,
  state,
  configured,
  linkResult,
  busy,
  onCreateLink,
  onRefreshStatus,
  onToggleNotifications,
}: TelegramConnectorControlsProps) {
  const connected = state === 'connected' || state === 'needs_reconnect';

  async function handleCopyLink(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Tautan Telegram disalin');
    } catch {
      toast.error('Gagal menyalin tautan Telegram.');
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-muted/25 p-3.5">
      {connected && state === 'connected' ? (
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <FieldLabel htmlFor="telegram-notify-switch" className="cursor-pointer">
              Notifikasi persetujuan
            </FieldLabel>
            <p className="text-xs text-muted-foreground">
              Kirim pesan saat ada draf baru yang menunggu persetujuan di Artha.
            </p>
          </div>
          <Switch
            id="telegram-notify-switch"
            checked={status?.notify_approvals ?? true}
            disabled={busy}
            onCheckedChange={onToggleNotifications}
            className="cursor-pointer disabled:cursor-not-allowed"
          />
        </div>
      ) : null}

      {!connected || state === 'needs_reconnect' ? (
        <div className="flex flex-col gap-2.5">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Buat tautan sekali pakai (berlaku 10 menit), buka di Telegram, lalu tekan{' '}
            <span className="font-medium text-foreground">Start</span> pada bot resmi Artha.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy || !configured}
              onClick={onCreateLink}
              className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
            >
              <SendIcon data-icon="inline-start" />
              {state === 'needs_reconnect' ? 'Buat tautan baru' : 'Buat tautan Telegram'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onRefreshStatus}
              className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
            >
              <RefreshCwIcon data-icon="inline-start" />
              Cek status koneksi
            </Button>
          </div>

          {linkResult !== null ? (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
              <p className="text-xs text-muted-foreground">
                Tautan siap digunakan hingga sekitar pukul{' '}
                <span className="font-medium text-foreground">
                  {formatExpiry(linkResult.expires_at)} WIB
                </span>
                .
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" className="min-h-11 cursor-pointer sm:min-h-8">
                  <a href={linkResult.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLinkIcon data-icon="inline-start" />
                    Buka di Telegram
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCopyLink(linkResult.url)}
                  className="min-h-11 cursor-pointer sm:min-h-8"
                >
                  <CopyIcon data-icon="inline-start" />
                  Salin tautan
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
