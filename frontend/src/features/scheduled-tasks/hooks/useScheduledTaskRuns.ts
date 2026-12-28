import { useCallback, useEffect, useRef, useState } from 'react';
import { listScheduledTaskRuns } from '@/features/scheduled-tasks/api/scheduled-tasks-api';
import type { ScheduledTaskRunResource } from '@/features/scheduled-tasks/types/schema';

export function useScheduledTaskRuns(workspaceId: string | null, taskId: string | null) {
  const [runs, setRuns] = useState<ScheduledTaskRunResource[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeKey = workspaceId !== null && taskId !== null ? `${workspaceId}:${taskId}` : null;

  const fetchRuns = useCallback(
    async (wsId: string, tId: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setError(null);

      try {
        const page = await listScheduledTaskRuns({
          workspaceId: wsId,
          taskId: tId,
          limit: 25,
          offset: 0,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setRuns(page.runs);
        setTotal(page.total);
        setLoadedKey(`${wsId}:${tId}`);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat riwayat eksekusi.');
        setLoadedKey(`${wsId}:${tId}`);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (workspaceId === null || taskId === null) {
      abortRef.current?.abort();
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    void listScheduledTaskRuns({
      workspaceId,
      taskId,
      limit: 25,
      offset: 0,
      signal: controller.signal,
    })
      .then((page) => {
        if (controller.signal.aborted) return;
        setRuns(page.runs);
        setTotal(page.total);
        setError(null);
        setLoadedKey(`${workspaceId}:${taskId}`);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat riwayat eksekusi.');
        setLoadedKey(`${workspaceId}:${taskId}`);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [taskId, workspaceId]);

  const refresh = useCallback(async () => {
    if (workspaceId === null || taskId === null) return;
    await fetchRuns(workspaceId, taskId);
  }, [fetchRuns, taskId, workspaceId]);

  const matchesActive = activeKey !== null && loadedKey === activeKey;

  return {
    runs: matchesActive ? runs : [],
    total: matchesActive ? total : 0,
    isLoading: activeKey !== null && (isLoading || !matchesActive),
    error: matchesActive ? error : null,
    refresh,
  };
}
