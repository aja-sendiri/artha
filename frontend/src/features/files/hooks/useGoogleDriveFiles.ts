import { useCallback, useEffect, useRef, useState } from 'react';
import {
  listGoogleDriveFiles,
  type GoogleDriveFileResource,
} from '@/features/files/api/googleWorkspaceFiles';

const DRIVE_PENDING_POLL_INTERVAL_MS = 4_000;

export interface UseGoogleDriveFilesOptions {
  readonly onSyncSettled?: (() => void) | undefined;
}

export interface UseGoogleDriveFilesResult {
  readonly files: readonly GoogleDriveFileResource[];
  readonly error: string | null;
  readonly reload: () => void;
}

export function useGoogleDriveFiles(
  workspaceId: string | null,
  options?: UseGoogleDriveFilesOptions,
): UseGoogleDriveFilesResult {
  const [state, setState] = useState<{
    readonly workspaceId: string | null;
    readonly files: readonly GoogleDriveFileResource[];
    readonly error: string | null;
  }>({ workspaceId: null, files: [], error: null });
  const [tick, setTick] = useState(0);
  const previousPendingIdsRef = useRef<Set<string>>(new Set());
  const onSyncSettledRef = useRef(options?.onSyncSettled);

  useEffect(() => {
    onSyncSettledRef.current = options?.onSyncSettled;
  }, [options?.onSyncSettled]);

  useEffect(() => {
    if (workspaceId === null) {
      previousPendingIdsRef.current = new Set();
      return;
    }
    const controller = new AbortController();
    listGoogleDriveFiles(workspaceId, { signal: controller.signal })
      .then((next) => {
        if (controller.signal.aborted) {
          return;
        }
        const nextPendingIds = new Set(
          next.filter((file) => file.sync_status === 'pending').map((file) => file.id),
        );
        const settled = Array.from(previousPendingIdsRef.current).some(
          (id) => !nextPendingIds.has(id),
        );
        previousPendingIdsRef.current = nextPendingIds;
        setState({ workspaceId, files: next, error: null });
        if (settled) {
          onSyncSettledRef.current?.();
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            workspaceId,
            files: [],
            error: err instanceof Error ? err.message : 'Gagal memuat file Google Drive.',
          });
        }
      });
    return () => {
      controller.abort();
    };
  }, [workspaceId, tick]);

  const isCurrent = state.workspaceId === workspaceId;
  const currentFiles = isCurrent ? state.files : [];
  const hasPending = currentFiles.some((file) => file.sync_status === 'pending');

  useEffect(() => {
    if (workspaceId === null || !hasPending) {
      return;
    }
    const timer = window.setInterval(() => {
      setTick((current) => current + 1);
    }, DRIVE_PENDING_POLL_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [hasPending, workspaceId]);

  const reload = useCallback(() => {
    setTick((current) => current + 1);
  }, []);

  return {
    files: currentFiles,
    error: isCurrent ? state.error : null,
    reload,
  };
}
