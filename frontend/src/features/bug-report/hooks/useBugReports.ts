import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  createBugReport,
  getBugReportScreenshotDownloadUrl,
  listBugReports,
  retryBugReport,
} from '@/features/bug-report/api/bug-reports-api';
import { isSafeDownloadUrl } from '@/features/files/api/getContextDownloadUrl';
import type { BugReportCategory, BugReportResource } from '@/features/bug-report/types/schema';
import {
  filterBugReports,
  type BugReportStatusFilter,
} from '@/features/bug-report/utils/bug-report-filters';
import { isBugReportInProgress } from '@/features/bug-report/utils/bug-report-formatters';

const POLL_INTERVAL_MS = 8000;

interface LoadedBugReportsState {
  readonly workspaceId: string;
  readonly requestKey: number;
  readonly items: BugReportResource[];
  readonly error: string | null;
}

export interface UseBugReportsResult {
  readonly items: BugReportResource[];
  readonly filteredItems: BugReportResource[];
  readonly searchQuery: string;
  readonly setSearchQuery: (value: string) => void;
  readonly statusFilter: BugReportStatusFilter;
  readonly setStatusFilter: (value: BugReportStatusFilter) => void;
  readonly resetFilters: () => void;
  readonly hasActiveFilter: boolean;
  readonly showSkeleton: boolean;
  readonly isRefreshing: boolean;
  readonly loadError: string | null;
  readonly retryLoad: () => void;
  readonly submitReport: (input: {
    readonly title: string;
    readonly description: string;
    readonly category: BugReportCategory;
    readonly page_url: string | null;
    readonly user_agent: string | null;
    readonly request_id: string;
    readonly screenshot: File | null;
  }) => Promise<{ readonly ok: boolean; readonly error: string | null; readonly created?: BugReportResource | undefined }>;
  readonly retryReport: (id: string) => Promise<{ readonly ok: boolean; readonly error: string | null }>;
  readonly openScreenshot: (id: string) => Promise<{
    readonly ok: boolean;
    readonly error: string | null;
    readonly url?: string | undefined;
  }>;
}

export function useBugReports(activeWorkspaceId: string | null): UseBugReportsResult {
  const [loadedState, setLoadedState] = useState<LoadedBugReportsState | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<BugReportStatusFilter>('all');
  const [requestKey, setRequestKey] = useState(0);
  const [pollGeneration, setPollGeneration] = useState(0);
  const activeWorkspaceRef = useRef<string | null>(activeWorkspaceId);
  const workspaceGenRef = useRef(0);

  useEffect(() => {
    if (activeWorkspaceRef.current !== activeWorkspaceId) {
      workspaceGenRef.current += 1;
    }
    activeWorkspaceRef.current = activeWorkspaceId;
  }, [activeWorkspaceId]);

  useEffect(() => {
    if (activeWorkspaceId === null) {
      return;
    }
    const controller = new AbortController();
    const workspaceId = activeWorkspaceId;
    const currentKey = requestKey;

    listBugReports({ workspaceId, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted || activeWorkspaceRef.current !== workspaceId) {
          return;
        }
        setLoadedState({
          workspaceId,
          requestKey: currentKey,
          items: response.items,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || activeWorkspaceRef.current !== workspaceId) {
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Gagal memuat daftar laporan bug.';
        setLoadedState((prev) => ({
          workspaceId,
          requestKey: currentKey,
          items: prev !== null && prev.workspaceId === workspaceId ? prev.items : [],
          error: message,
        }));
      });

    return () => {
      controller.abort();
    };
  }, [activeWorkspaceId, requestKey]);

  const hasCurrentWorkspaceData =
    activeWorkspaceId !== null &&
    loadedState !== null &&
    loadedState.workspaceId === activeWorkspaceId;

  const isCurrentRequestLoaded =
    hasCurrentWorkspaceData && loadedState.requestKey === requestKey;

  const showSkeleton = activeWorkspaceId !== null && !hasCurrentWorkspaceData;
  const isRefreshing = hasCurrentWorkspaceData && !isCurrentRequestLoaded;
  const items = useMemo(
    () => (hasCurrentWorkspaceData && loadedState !== null ? loadedState.items : []),
    [hasCurrentWorkspaceData, loadedState],
  );
  const loadError =
    hasCurrentWorkspaceData && loadedState !== null ? loadedState.error : null;

  const filteredItems = useMemo(
    () => filterBugReports(items, searchQuery, statusFilter),
    [items, searchQuery, statusFilter],
  );
  const hasActiveFilter = statusFilter !== 'all' || searchQuery.trim() !== '';

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setStatusFilter('all');
  }, []);

  const hasInProgress = useMemo(
    () => items.some((item) => isBugReportInProgress(item.status)),
    [items],
  );

  useEffect(() => {
    if (!hasInProgress) {
      return;
    }
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        setRequestKey((prev) => prev + 1);
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [hasInProgress, pollGeneration]);

  const retryLoad = useCallback(() => {
    setRequestKey((prev) => prev + 1);
  }, []);

  const submitReport = useCallback(
    async (input: {
      readonly title: string;
      readonly description: string;
      readonly category: BugReportCategory;
      readonly page_url: string | null;
      readonly user_agent: string | null;
      readonly request_id: string;
      readonly screenshot: File | null;
    }) => {
      if (activeWorkspaceId === null) {
        return { ok: false, error: 'Workspace aktif belum tersedia.' };
      }
      const originWorkspaceId = activeWorkspaceId;
      const originGen = workspaceGenRef.current;
      try {
        const created = await createBugReport(originWorkspaceId, input);
        if (workspaceGenRef.current !== originGen) {
          return { ok: false, error: null };
        }
        setLoadedState((prev) =>
          prev !== null && prev.workspaceId === originWorkspaceId
            ? { ...prev, items: [created, ...prev.items.filter((item) => item.id !== created.id)] }
            : prev,
        );
        setPollGeneration((value) => value + 1);
        toast.success(`Laporan bug ${created.code} berhasil dikirim.`);
        return { ok: true, error: null, created };
      } catch (err: unknown) {
        if (workspaceGenRef.current !== originGen) {
          return { ok: false, error: null };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal mengirim laporan bug.',
        };
      }
    },
    [activeWorkspaceId],
  );

  const retryReport = useCallback(
    async (id: string) => {
      if (activeWorkspaceId === null) {
        return { ok: false, error: 'Workspace aktif belum tersedia.' };
      }
      const originWorkspaceId = activeWorkspaceId;
      const originGen = workspaceGenRef.current;
      try {
        const updated = await retryBugReport(originWorkspaceId, id);
        if (workspaceGenRef.current !== originGen) {
          return { ok: false, error: null };
        }
        setLoadedState((prev) =>
          prev !== null && prev.workspaceId === originWorkspaceId
            ? {
                ...prev,
                items: prev.items.map((item) => (item.id === updated.id ? updated : item)),
              }
            : prev,
        );
        toast.success(`Laporan bug ${updated.code} dikirim ulang untuk diproses.`);
        return { ok: true, error: null };
      } catch (err: unknown) {
        if (workspaceGenRef.current !== originGen) {
          return { ok: false, error: null };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal mengirim ulang laporan bug.',
        };
      }
    },
    [activeWorkspaceId],
  );

  const openScreenshot = useCallback(
    async (id: string) => {
      if (activeWorkspaceId === null) {
        return { ok: false, error: 'Workspace aktif belum tersedia.' };
      }
      const originWorkspaceId = activeWorkspaceId;
      const originGen = workspaceGenRef.current;
      try {
        const download = await getBugReportScreenshotDownloadUrl(originWorkspaceId, id);
        if (workspaceGenRef.current !== originGen) {
          return { ok: false, error: null };
        }
        if (!isSafeDownloadUrl(download.url, Boolean(import.meta.env?.DEV))) {
          return { ok: false, error: 'Tautan lampiran tidak valid.' };
        }
        return { ok: true, error: null, url: download.url };
      } catch (err: unknown) {
        if (workspaceGenRef.current !== originGen) {
          return { ok: false, error: null };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal membuka lampiran screenshot.',
        };
      }
    },
    [activeWorkspaceId],
  );

  return {
    items,
    filteredItems,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    resetFilters,
    hasActiveFilter,
    showSkeleton,
    isRefreshing,
    loadError,
    retryLoad,
    submitReport,
    retryReport,
    openScreenshot,
  };
}
