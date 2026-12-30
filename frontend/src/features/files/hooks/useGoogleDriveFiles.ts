import { useCallback, useEffect, useState } from 'react';
import {
  listGoogleDriveFiles,
  type GoogleDriveFileResource,
} from '@/features/files/api/googleWorkspaceFiles';

export interface UseGoogleDriveFilesResult {
  readonly files: readonly GoogleDriveFileResource[];
  readonly error: string | null;
  readonly reload: () => void;
}

export function useGoogleDriveFiles(workspaceId: string | null): UseGoogleDriveFilesResult {
  const [state, setState] = useState<{
    readonly workspaceId: string | null;
    readonly files: readonly GoogleDriveFileResource[];
    readonly error: string | null;
  }>({ workspaceId: null, files: [], error: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (workspaceId === null) {
      return;
    }
    const controller = new AbortController();
    listGoogleDriveFiles(workspaceId, { signal: controller.signal })
      .then((next) => {
        if (!controller.signal.aborted) {
          setState({ workspaceId, files: next, error: null });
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

  const reload = useCallback(() => {
    setTick((current) => current + 1);
  }, []);

  const isCurrent = state.workspaceId === workspaceId;
  return {
    files: isCurrent ? state.files : [],
    error: isCurrent ? state.error : null,
    reload,
  };
}
