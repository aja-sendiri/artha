import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { getDashboard, saveDashboardLayout } from '@/features/dashboard/api/dashboard-api';
import type {
  DashboardLayoutState,
  DashboardRange,
  DashboardSnapshot,
  DashboardWidgetId,
} from '@/features/dashboard/types/schema';
import {
  resolveDashboardLayoutState,
  toggleWidgetVisibility,
} from '@/features/dashboard/utils/dashboard-layout';

const LAYOUT_SAVE_DEBOUNCE_MS = 450;

interface LoadedDashboardState {
  readonly workspaceId: string;
  readonly range: DashboardRange;
  readonly snapshot: DashboardSnapshot;
}

interface LayoutHolder {
  readonly workspaceId: string;
  readonly layout: DashboardLayoutState;
}

interface PendingSaveEntry {
  readonly workspaceId: string;
  readonly layout: DashboardLayoutState;
  readonly rev: number;
}

export interface UseDashboardOptions {
  readonly workspaceId: string | null;
  readonly range: DashboardRange;
  readonly approvalsPendingCount?: number | undefined;
}

export interface UseDashboardResult {
  readonly snapshot: DashboardSnapshot | null;
  readonly layout: DashboardLayoutState;
  readonly showSkeleton: boolean;
  readonly isRefreshing: boolean;
  readonly isStaleRange: boolean;
  readonly errorMessage: string | null;
  readonly refresh: () => void;
  readonly commitLayout: (nextLayout: DashboardLayoutState) => void;
  readonly setWidgetVisible: (widgetId: DashboardWidgetId, visible: boolean) => void;
}

export function useDashboard({
  workspaceId,
  range,
  approvalsPendingCount,
}: UseDashboardOptions): UseDashboardResult {
  const [loadedState, setLoadedState] = useState<LoadedDashboardState | null>(null);
  const [layoutHolder, setLayoutHolder] = useState<LayoutHolder | null>(null);
  const [loadError, setLoadError] = useState<{
    readonly workspaceId: string;
    readonly message: string;
  } | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [silentRefreshTick, setSilentRefreshTick] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const activeWorkspaceRef = useRef<string | null>(workspaceId);
  const workspaceGenRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<PendingSaveEntry | null>(null);
  const saveRevMapRef = useRef<Map<string, number>>(new Map());
  const lastCountByWsRef = useRef<{
    readonly workspaceId: string | null;
    readonly count: number | undefined;
  }>({ workspaceId, count: approvalsPendingCount });
  const silentNextRef = useRef(false);

  const sendLayoutPersist = useCallback((entry: PendingSaveEntry) => {
    void saveDashboardLayout({
      workspaceId: entry.workspaceId,
      layout: entry.layout,
    }).catch(() => {
      const latestRev = saveRevMapRef.current.get(entry.workspaceId) ?? 0;
      if (latestRev === entry.rev && activeWorkspaceRef.current === entry.workspaceId) {
        toast.error('Gagal menyimpan tata letak dashboard.');
      }
    });
  }, []);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (pending !== null) {
      sendLayoutPersist(pending);
    }
  }, [sendLayoutPersist]);

  useEffect(() => {
    if (activeWorkspaceRef.current !== workspaceId) {
      flushPendingSave();
      workspaceGenRef.current += 1;
      lastCountByWsRef.current = { workspaceId, count: approvalsPendingCount };
    }
    activeWorkspaceRef.current = workspaceId;
  }, [approvalsPendingCount, flushPendingSave, workspaceId]);

  useEffect(() => {
    return () => {
      flushPendingSave();
    };
  }, [flushPendingSave]);

  useEffect(() => {
    if (workspaceId === null) {
      return;
    }
    const prev = lastCountByWsRef.current;
    if (
      prev.workspaceId === workspaceId &&
      prev.count !== undefined &&
      approvalsPendingCount !== undefined &&
      prev.count !== approvalsPendingCount
    ) {
      silentNextRef.current = true;
      setSilentRefreshTick((tick) => tick + 1);
    }
    lastCountByWsRef.current = { workspaceId, count: approvalsPendingCount };
  }, [approvalsPendingCount, workspaceId]);

  useEffect(() => {
    if (workspaceId === null) {
      return;
    }
    const controller = new AbortController();
    const requestWsId = workspaceId;
    const requestRange = range;
    const gen = workspaceGenRef.current;
    const isSilent = silentNextRef.current;
    silentNextRef.current = false;

    if (!isSilent) {
      setIsRefreshing(true);
    }

    getDashboard({
      workspaceId: requestWsId,
      range: requestRange,
      signal: controller.signal,
      silent: isSilent,
    })
      .then((snapshot) => {
        if (
          controller.signal.aborted ||
          activeWorkspaceRef.current !== requestWsId ||
          workspaceGenRef.current !== gen
        ) {
          return;
        }
        setLoadedState({ workspaceId: requestWsId, range: requestRange, snapshot });
        setLoadError(null);
        setLayoutHolder((current) => {
          if (current !== null && current.workspaceId === requestWsId) {
            return current;
          }
          return {
            workspaceId: requestWsId,
            layout: resolveDashboardLayoutState(snapshot.layout),
          };
        });
        setIsRefreshing(false);
      })
      .catch((error: unknown) => {
        if (
          controller.signal.aborted ||
          (error instanceof Error && error.name === 'AbortError') ||
          activeWorkspaceRef.current !== requestWsId ||
          workspaceGenRef.current !== gen
        ) {
          return;
        }
        const message =
          error instanceof Error ? error.message : 'Gagal memuat ringkasan dashboard.';
        setLoadError({ workspaceId: requestWsId, message });
        setIsRefreshing(false);
      });

    return () => {
      controller.abort();
    };
  }, [range, refreshTick, silentRefreshTick, workspaceId]);

  const schedulePersistLayout = useCallback(
    (targetWorkspaceId: string, nextLayout: DashboardLayoutState) => {
      const nextRev = (saveRevMapRef.current.get(targetWorkspaceId) ?? 0) + 1;
      saveRevMapRef.current.set(targetWorkspaceId, nextRev);
      pendingSaveRef.current = {
        workspaceId: targetWorkspaceId,
        layout: nextLayout,
        rev: nextRev,
      };
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        const toSave = pendingSaveRef.current;
        pendingSaveRef.current = null;
        if (toSave !== null) {
          sendLayoutPersist(toSave);
        }
      }, LAYOUT_SAVE_DEBOUNCE_MS);
    },
    [sendLayoutPersist],
  );

  const commitLayout = useCallback(
    (nextLayout: DashboardLayoutState) => {
      if (workspaceId === null) {
        return;
      }
      setLayoutHolder({ workspaceId, layout: nextLayout });
      schedulePersistLayout(workspaceId, nextLayout);
    },
    [schedulePersistLayout, workspaceId],
  );

  const activeLayout =
    layoutHolder !== null && layoutHolder.workspaceId === workspaceId
      ? layoutHolder.layout
      : resolveDashboardLayoutState(
          loadedState !== null && loadedState.workspaceId === workspaceId
            ? loadedState.snapshot.layout
            : null,
        );

  const setWidgetVisible = useCallback(
    (widgetId: DashboardWidgetId, visible: boolean) => {
      commitLayout(toggleWidgetVisibility(activeLayout, widgetId, visible));
    },
    [activeLayout, commitLayout],
  );

  const refresh = useCallback(() => {
    setRefreshTick((tick) => tick + 1);
  }, []);

  const scopedLoaded =
    loadedState !== null && loadedState.workspaceId === workspaceId ? loadedState : null;
  const snapshot = scopedLoaded !== null ? scopedLoaded.snapshot : null;
  const isStaleRange = scopedLoaded !== null && scopedLoaded.range !== range;
  const errorMessage =
    loadError !== null && loadError.workspaceId === workspaceId ? loadError.message : null;
  const showSkeleton = workspaceId !== null && snapshot === null && errorMessage === null;

  return {
    snapshot,
    layout: activeLayout,
    showSkeleton,
    isRefreshing: workspaceId !== null && isRefreshing,
    isStaleRange,
    errorMessage,
    refresh,
    commitLayout,
    setWidgetVisible,
  };
}
