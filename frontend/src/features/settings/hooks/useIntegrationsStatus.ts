import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  createGmailAuthUrl,
  disconnectGmail,
  getGmailStatus,
} from '@/features/settings/api/gmail-api';
import {
  createGoogleCalendarAuthUrl,
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
  listGoogleCalendars,
  updateGoogleCalendarSettings,
  type GoogleCalendarListItem,
  type GoogleCalendarStatus,
} from '@/features/settings/api/google-calendar-api';
import {
  createGoogleWorkspaceAuthUrl,
  disconnectGoogleWorkspace,
  getGoogleWorkspaceStatus,
  type GoogleWorkspaceStatus,
} from '@/features/settings/api/google-workspace-api';
import {
  createTelegramLinkUrl,
  disconnectTelegram,
  getTelegramStatus,
  updateTelegramSettings,
  type TelegramLinkUrlResult,
  type TelegramStatus,
} from '@/features/settings/api/telegram-api';
import type { GmailStatus } from '@/features/settings/types/schema';
import { ApiError } from '@/lib/api-client';

export type BusyIntegrationId =
  | 'gmail'
  | 'google-workspace'
  | 'google-calendar'
  | 'telegram'
  | null;

export interface UseIntegrationsStatusResult {
  readonly gmailStatus: GmailStatus | null;
  readonly gmailError: string | null;
  readonly workspaceStatus: GoogleWorkspaceStatus | null;
  readonly workspaceError: string | null;
  readonly calendarStatus: GoogleCalendarStatus | null;
  readonly calendarError: string | null;
  readonly calendars: readonly GoogleCalendarListItem[];
  readonly calendarsLoading: boolean;
  readonly telegramStatus: TelegramStatus | null;
  readonly telegramError: string | null;
  readonly telegramLink: TelegramLinkUrlResult | null;
  readonly loading: boolean;
  readonly busyId: BusyIntegrationId;
  readonly retry: () => void;
  readonly connectGmail: () => void;
  readonly disconnectGmail: () => Promise<void>;
  readonly connectWorkspace: () => Promise<void>;
  readonly disconnectWorkspace: () => Promise<void>;
  readonly connectCalendar: () => Promise<void>;
  readonly disconnectCalendar: () => Promise<void>;
  readonly updateCalendarDefault: (calendarId: string) => Promise<void>;
  readonly loadCalendars: () => Promise<void>;
  readonly createTelegramLink: () => Promise<void>;
  readonly toggleTelegramNotifications: (enabled: boolean) => Promise<void>;
  readonly disconnectTelegram: () => Promise<void>;
  readonly refreshTelegramStatus: () => Promise<void>;
}

function errorMessage(reason: unknown, fallback: string): string {
  return reason instanceof ApiError ? reason.message : fallback;
}

export function useIntegrationsStatus(): UseIntegrationsStatusResult {
  const [gmailStatus, setGmailStatus] = useState<GmailStatus | null>(null);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [workspaceStatus, setWorkspaceStatus] = useState<GoogleWorkspaceStatus | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [calendarStatus, setCalendarStatus] = useState<GoogleCalendarStatus | null>(null);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendars, setCalendars] = useState<readonly GoogleCalendarListItem[]>([]);
  const [calendarsLoading, setCalendarsLoading] = useState(false);
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus | null>(null);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [telegramLink, setTelegramLink] = useState<TelegramLinkUrlResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<BusyIntegrationId>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.allSettled([
      getGmailStatus(controller.signal),
      getGoogleWorkspaceStatus(controller.signal),
      getGoogleCalendarStatus(controller.signal),
      getTelegramStatus(controller.signal),
    ]).then(([gmailResult, workspaceResult, calendarResult, telegramResult]) => {
      if (controller.signal.aborted) {
        return;
      }
      if (gmailResult.status === 'fulfilled') {
        setGmailStatus(gmailResult.value);
        setGmailError(null);
      } else {
        setGmailError(errorMessage(gmailResult.reason, 'Status Gmail gagal dimuat.'));
      }
      if (workspaceResult.status === 'fulfilled') {
        setWorkspaceStatus(workspaceResult.value);
        setWorkspaceError(null);
      } else {
        setWorkspaceError(
          errorMessage(workspaceResult.reason, 'Status Google Workspace gagal dimuat.'),
        );
      }
      if (calendarResult.status === 'fulfilled') {
        setCalendarStatus(calendarResult.value);
        setCalendarError(null);
      } else {
        setCalendarError(
          errorMessage(calendarResult.reason, 'Status Google Calendar gagal dimuat.'),
        );
      }
      if (telegramResult.status === 'fulfilled') {
        setTelegramStatus(telegramResult.value);
        setTelegramError(null);
        if (telegramResult.value.connected && !telegramResult.value.needs_reconnect) {
          setTelegramLink(null);
        }
      } else {
        setTelegramError(errorMessage(telegramResult.reason, 'Status Telegram gagal dimuat.'));
      }
      setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setLoading(true);
    setGmailError(null);
    setWorkspaceError(null);
    setCalendarError(null);
    setTelegramError(null);
    setAttempt((current) => current + 1);
  }, []);

  const connectGmail = useCallback(() => {
    setBusyId('gmail');
    createGmailAuthUrl()
      .then(({ url }) => {
        window.location.assign(url);
      })
      .catch((err: unknown) => {
        toast.error(errorMessage(err, 'Gagal membuka halaman Google.'));
        setBusyId(null);
      });
  }, []);

  const handleDisconnectGmail = useCallback(async () => {
    setBusyId('gmail');
    try {
      setGmailStatus(await disconnectGmail());
      toast.success('Koneksi Gmail diputuskan.');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Gagal memutuskan koneksi Gmail.'));
    } finally {
      setBusyId(null);
    }
  }, []);

  const connectWorkspace = useCallback(async () => {
    setBusyId('google-workspace');
    try {
      window.location.assign(await createGoogleWorkspaceAuthUrl());
    } catch (err: unknown) {
      setBusyId(null);
      toast.error(errorMessage(err, 'Gagal membuka halaman otorisasi Google.'));
    }
  }, []);

  const handleDisconnectWorkspace = useCallback(async () => {
    setBusyId('google-workspace');
    try {
      setWorkspaceStatus(await disconnectGoogleWorkspace());
      toast.success('Koneksi Google Workspace diputuskan.');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Gagal memutuskan koneksi Google Workspace.'));
    } finally {
      setBusyId(null);
    }
  }, []);

  const connectCalendar = useCallback(async () => {
    setBusyId('google-calendar');
    try {
      window.location.assign(await createGoogleCalendarAuthUrl());
    } catch (err: unknown) {
      setBusyId(null);
      toast.error(errorMessage(err, 'Gagal membuka halaman otorisasi Google Calendar.'));
    }
  }, []);

  const handleDisconnectCalendar = useCallback(async () => {
    setBusyId('google-calendar');
    try {
      setCalendarStatus(await disconnectGoogleCalendar());
      setCalendars([]);
      toast.success('Koneksi Google Calendar diputuskan.');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Gagal memutuskan koneksi Google Calendar.'));
    } finally {
      setBusyId(null);
    }
  }, []);

  const loadCalendars = useCallback(async () => {
    setCalendarsLoading(true);
    try {
      setCalendars(await listGoogleCalendars());
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Gagal memuat daftar kalender.'));
    } finally {
      setCalendarsLoading(false);
    }
  }, []);

  const updateCalendarDefault = useCallback(async (calendarId: string) => {
    setBusyId('google-calendar');
    try {
      setCalendarStatus(
        await updateGoogleCalendarSettings({ default_calendar_id: calendarId }),
      );
      toast.success('Kalender utama diperbarui.');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Gagal memperbarui kalender utama.'));
    } finally {
      setBusyId(null);
    }
  }, []);

  const handleCreateTelegramLink = useCallback(async () => {
    setBusyId('telegram');
    try {
      setTelegramLink(await createTelegramLinkUrl(null));
      toast.success('Tautan bot Telegram siap dibuka.');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Gagal membuat tautan Telegram.'));
    } finally {
      setBusyId(null);
    }
  }, []);

  const handleRefreshTelegramStatus = useCallback(async () => {
    setBusyId('telegram');
    try {
      const next = await getTelegramStatus();
      setTelegramStatus(next);
      setTelegramError(null);
      if (next.connected && !next.needs_reconnect) {
        setTelegramLink(null);
        toast.success('Telegram sudah terhubung.');
      } else {
        toast.info('Telegram belum terhubung. Pastikan sudah menekan Start di bot.');
      }
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Gagal memeriksa status Telegram.'));
    } finally {
      setBusyId(null);
    }
  }, []);

  const toggleTelegramNotifications = useCallback(async (enabled: boolean) => {
    setBusyId('telegram');
    try {
      setTelegramStatus(await updateTelegramSettings({ notify_approvals: enabled }));
      toast.success(
        enabled ? 'Notifikasi Telegram diaktifkan.' : 'Notifikasi Telegram dijeda.',
      );
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Gagal memperbarui pengaturan Telegram.'));
    } finally {
      setBusyId(null);
    }
  }, []);

  const handleDisconnectTelegram = useCallback(async () => {
    setBusyId('telegram');
    try {
      setTelegramStatus(await disconnectTelegram());
      setTelegramLink(null);
      toast.success('Koneksi Telegram diputuskan.');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Gagal memutuskan koneksi Telegram.'));
    } finally {
      setBusyId(null);
    }
  }, []);

  return {
    gmailStatus,
    gmailError,
    workspaceStatus,
    workspaceError,
    calendarStatus,
    calendarError,
    calendars,
    calendarsLoading,
    telegramStatus,
    telegramError,
    telegramLink,
    loading,
    busyId,
    retry,
    connectGmail,
    disconnectGmail: handleDisconnectGmail,
    connectWorkspace,
    disconnectWorkspace: handleDisconnectWorkspace,
    connectCalendar,
    disconnectCalendar: handleDisconnectCalendar,
    updateCalendarDefault,
    loadCalendars,
    createTelegramLink: handleCreateTelegramLink,
    toggleTelegramNotifications,
    disconnectTelegram: handleDisconnectTelegram,
    refreshTelegramStatus: handleRefreshTelegramStatus,
  };
}
