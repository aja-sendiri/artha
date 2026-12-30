import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  createGmailAuthUrl,
  disconnectGmail,
  getGmailStatus,
} from '@/features/settings/api/gmail-api';
import {
  createGoogleWorkspaceAuthUrl,
  disconnectGoogleWorkspace,
  getGoogleWorkspaceStatus,
  type GoogleWorkspaceStatus,
} from '@/features/settings/api/google-workspace-api';
import type { GmailStatus } from '@/features/settings/types/schema';
import { ApiError } from '@/lib/api-client';

export interface UseIntegrationsStatusResult {
  readonly gmailStatus: GmailStatus | null;
  readonly gmailError: string | null;
  readonly workspaceStatus: GoogleWorkspaceStatus | null;
  readonly workspaceError: string | null;
  readonly loading: boolean;
  readonly busyId: 'gmail' | 'google-workspace' | null;
  readonly retry: () => void;
  readonly connectGmail: () => void;
  readonly disconnectGmail: () => Promise<void>;
  readonly connectWorkspace: () => Promise<void>;
  readonly disconnectWorkspace: () => Promise<void>;
}

export function useIntegrationsStatus(): UseIntegrationsStatusResult {
  const [gmailStatus, setGmailStatus] = useState<GmailStatus | null>(null);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [workspaceStatus, setWorkspaceStatus] = useState<GoogleWorkspaceStatus | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<'gmail' | 'google-workspace' | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.allSettled([
      getGmailStatus(controller.signal),
      getGoogleWorkspaceStatus(controller.signal),
    ]).then(([gmailResult, workspaceResult]) => {
      if (controller.signal.aborted) {
        return;
      }
      if (gmailResult.status === 'fulfilled') {
        setGmailStatus(gmailResult.value);
        setGmailError(null);
      } else {
        setGmailError(
          gmailResult.reason instanceof ApiError
            ? gmailResult.reason.message
            : 'Status Gmail gagal dimuat.',
        );
      }
      if (workspaceResult.status === 'fulfilled') {
        setWorkspaceStatus(workspaceResult.value);
        setWorkspaceError(null);
      } else {
        setWorkspaceError(
          workspaceResult.reason instanceof ApiError
            ? workspaceResult.reason.message
            : 'Status Google Workspace gagal dimuat.',
        );
      }
      setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setLoading(true);
    setGmailError(null);
    setWorkspaceError(null);
    setAttempt((current) => current + 1);
  }, []);

  const connectGmail = useCallback(() => {
    setBusyId('gmail');
    createGmailAuthUrl()
      .then(({ url }) => {
        window.location.assign(url);
      })
      .catch((err: unknown) => {
        toast.error(err instanceof ApiError ? err.message : 'Gagal membuka halaman Google.');
        setBusyId(null);
      });
  }, []);

  const handleDisconnectGmail = useCallback(async () => {
    setBusyId('gmail');
    try {
      const next = await disconnectGmail();
      setGmailStatus(next);
      toast.success('Koneksi Gmail diputuskan.');
    } catch (err: unknown) {
      toast.error(err instanceof ApiError ? err.message : 'Gagal memutuskan koneksi Gmail.');
    } finally {
      setBusyId(null);
    }
  }, []);

  const connectWorkspace = useCallback(async () => {
    setBusyId('google-workspace');
    try {
      const url = await createGoogleWorkspaceAuthUrl();
      window.location.assign(url);
    } catch (err: unknown) {
      setBusyId(null);
      toast.error(
        err instanceof ApiError ? err.message : 'Gagal membuka halaman otorisasi Google.',
      );
    }
  }, []);

  const handleDisconnectWorkspace = useCallback(async () => {
    setBusyId('google-workspace');
    try {
      const next = await disconnectGoogleWorkspace();
      setWorkspaceStatus(next);
      toast.success('Koneksi Google Workspace diputuskan.');
    } catch (err: unknown) {
      toast.error(
        err instanceof ApiError ? err.message : 'Gagal memutuskan koneksi Google Workspace.',
      );
    } finally {
      setBusyId(null);
    }
  }, []);

  return {
    gmailStatus,
    gmailError,
    workspaceStatus,
    workspaceError,
    loading,
    busyId,
    retry,
    connectGmail,
    disconnectGmail: handleDisconnectGmail,
    connectWorkspace,
    disconnectWorkspace: handleDisconnectWorkspace,
  };
}
