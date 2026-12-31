import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  downloadGoogleDriveFile,
  syncGoogleDriveFile,
  unlinkGoogleDriveFile,
  type GoogleDriveFileResource,
} from '@/features/files/api/googleWorkspaceFiles';
import {
  getGoogleDriveDownloadExtension,
  getGoogleDriveFallbackDownloadName,
} from '@/features/files/utils/unified-files';
import { ApiError } from '@/lib/api-client';

export interface UseGoogleDriveFileActionsOptions {
  readonly activeWorkspaceId: string | null;
  readonly onMutated: () => void;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') {
    return;
  }
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1_000);
}

export function useGoogleDriveFileActions({
  activeWorkspaceId,
  onMutated,
}: UseGoogleDriveFileActionsOptions) {
  const [pendingUnlink, setPendingUnlink] = useState<GoogleDriveFileResource | null>(null);
  const [syncingDriveId, setSyncingDriveId] = useState<string | null>(null);
  const [downloadingDriveId, setDownloadingDriveId] = useState<string | null>(null);
  const [unlinkingDriveId, setUnlinkingDriveId] = useState<string | null>(null);
  const activeWorkspaceIdRef = useRef<string | null>(activeWorkspaceId);

  useLayoutEffect(() => {
    if (activeWorkspaceIdRef.current !== activeWorkspaceId) {
      activeWorkspaceIdRef.current = activeWorkspaceId;
      setPendingUnlink(null);
      setSyncingDriveId(null);
      setDownloadingDriveId(null);
      setUnlinkingDriveId(null);
    }
  }, [activeWorkspaceId]);

  const syncDriveFile = useCallback(
    async (file: GoogleDriveFileResource): Promise<void> => {
      if (activeWorkspaceId === null) return;
      const originWorkspaceId = activeWorkspaceId;
      setSyncingDriveId(file.id);
      try {
        await syncGoogleDriveFile(originWorkspaceId, file.id);
        if (activeWorkspaceIdRef.current !== originWorkspaceId) return;
        toast.success('Sinkronisasi dijadwalkan', { description: file.file_name });
        onMutated();
      } catch (err: unknown) {
        if (activeWorkspaceIdRef.current !== originWorkspaceId) return;
        toast.error(err instanceof ApiError ? err.message : 'Gagal menyinkronkan file.');
      } finally {
        if (activeWorkspaceIdRef.current === originWorkspaceId) {
          setSyncingDriveId(null);
        }
      }
    },
    [activeWorkspaceId, onMutated],
  );

  const downloadDriveFile = useCallback(
    async (file: GoogleDriveFileResource): Promise<void> => {
      if (activeWorkspaceId === null) return;
      const originWorkspaceId = activeWorkspaceId;
      setDownloadingDriveId(file.id);
      try {
        const fallbackName = getGoogleDriveFallbackDownloadName(file);
        const { blob, fileName } = await downloadGoogleDriveFile(
          originWorkspaceId,
          file.id,
          fallbackName,
        );
        if (activeWorkspaceIdRef.current !== originWorkspaceId) return;
        triggerBlobDownload(blob, fileName);
        toast.success(`Mengunduh ${getGoogleDriveDownloadExtension(file)}`, {
          description: fileName,
        });
      } catch (err: unknown) {
        if (activeWorkspaceIdRef.current !== originWorkspaceId) return;
        toast.error(err instanceof ApiError ? err.message : 'Gagal mengunduh file Google Drive.');
      } finally {
        if (activeWorkspaceIdRef.current === originWorkspaceId) {
          setDownloadingDriveId(null);
        }
      }
    },
    [activeWorkspaceId],
  );

  const confirmUnlinkDriveFile = useCallback(async (): Promise<void> => {
    if (pendingUnlink === null || activeWorkspaceId === null) return;
    const originWorkspaceId = activeWorkspaceId;
    const target = pendingUnlink;
    setPendingUnlink(null);
    setUnlinkingDriveId(target.id);
    try {
      await unlinkGoogleDriveFile(originWorkspaceId, target.id);
      if (activeWorkspaceIdRef.current !== originWorkspaceId) return;
      toast.success('Tautan dilepas', {
        description: `File "${target.file_name}" tetap aman di Google Drive.`,
      });
      onMutated();
    } catch (err: unknown) {
      if (activeWorkspaceIdRef.current !== originWorkspaceId) return;
      toast.error(err instanceof ApiError ? err.message : 'Gagal melepas tautan file.');
    } finally {
      if (activeWorkspaceIdRef.current === originWorkspaceId) {
        setUnlinkingDriveId(null);
      }
    }
  }, [activeWorkspaceId, onMutated, pendingUnlink]);

  return {
    pendingUnlink,
    setPendingUnlink,
    syncingDriveId,
    downloadingDriveId,
    unlinkingDriveId,
    syncDriveFile,
    downloadDriveFile,
    confirmUnlinkDriveFile,
  };
}
