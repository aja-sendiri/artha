import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createScheduledTask,
  deleteScheduledTask,
  listScheduledTasks,
  pauseScheduledTask,
  resumeScheduledTask,
  runScheduledTaskNow,
  updateScheduledTask,
} from '@/features/scheduled-tasks/api/scheduled-tasks-api';
import type {
  CreateScheduledTaskPayload,
  ScheduledTaskResource,
  UpdateScheduledTaskPayload,
} from '@/features/scheduled-tasks/types/schema';

export function useScheduledTasks(workspaceId: string | null) {
  const [items, setItems] = useState<ScheduledTaskResource[]>([]);
  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyTaskIds, setBusyTaskIds] = useState<ReadonlySet<string>>(new Set());
  const [prevWorkspaceId, setPrevWorkspaceId] = useState<string | null>(workspaceId);
  const abortRef = useRef<AbortController | null>(null);
  const workspaceGenRef = useRef(0);

  if (prevWorkspaceId !== workspaceId) {
    setPrevWorkspaceId(workspaceId);
    setItems([]);
    setLoadedWorkspaceId(null);
    setLoadError(null);
    setIsRefreshing(false);
    setBusyTaskIds(new Set());
  }

  useEffect(() => {
    workspaceGenRef.current += 1;
  }, [workspaceId]);

  const showSkeleton = workspaceId === null || loadedWorkspaceId !== workspaceId;

  const setTaskBusy = useCallback((taskId: string, busy: boolean) => {
    setBusyTaskIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(taskId);
      else next.delete(taskId);
      return next;
    });
  }, []);

  const fetchTasks = useCallback(
    async (targetWorkspaceId: string, isManualRefresh = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (isManualRefresh) {
        setIsRefreshing(true);
      }
      setLoadError(null);

      try {
        const data = await listScheduledTasks({
          workspaceId: targetWorkspaceId,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setItems(data);
        setLoadedWorkspaceId(targetWorkspaceId);
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error ? error.message : 'Gagal memuat daftar jadwal.';
        setLoadError(message);
        setLoadedWorkspaceId(targetWorkspaceId);
      } finally {
        if (!controller.signal.aborted) {
          setIsRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (workspaceId === null) {
      abortRef.current?.abort();
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    void listScheduledTasks({
      workspaceId,
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data);
        setLoadError(null);
        setLoadedWorkspaceId(workspaceId);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : 'Gagal memuat daftar jadwal.');
        setLoadedWorkspaceId(workspaceId);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsRefreshing(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [workspaceId]);

  const refresh = useCallback(async () => {
    if (workspaceId === null) return;
    await fetchTasks(workspaceId, true);
  }, [fetchTasks, workspaceId]);

  const createTask = useCallback(
    async (payload: CreateScheduledTaskPayload): Promise<ScheduledTaskResource> => {
      if (workspaceId === null) {
        throw new Error('Pilih workspace terlebih dahulu.');
      }
      const gen = workspaceGenRef.current;
      const created = await createScheduledTask(workspaceId, payload);
      if (workspaceGenRef.current === gen) {
        setItems((prev) => [created, ...prev]);
      }
      return created;
    },
    [workspaceId],
  );

  const editTask = useCallback(
    async (id: string, payload: UpdateScheduledTaskPayload): Promise<ScheduledTaskResource> => {
      if (workspaceId === null) {
        throw new Error('Pilih workspace terlebih dahulu.');
      }
      const gen = workspaceGenRef.current;
      setTaskBusy(id, true);
      try {
        const updated = await updateScheduledTask(workspaceId, id, payload);
        if (workspaceGenRef.current === gen) {
          setItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
        }
        return updated;
      } finally {
        if (workspaceGenRef.current === gen) {
          setTaskBusy(id, false);
        }
      }
    },
    [setTaskBusy, workspaceId],
  );

  const togglePause = useCallback(
    async (task: ScheduledTaskResource): Promise<ScheduledTaskResource> => {
      if (workspaceId === null) {
        throw new Error('Pilih workspace terlebih dahulu.');
      }
      const gen = workspaceGenRef.current;
      setTaskBusy(task.id, true);
      try {
        const updated =
          task.status === 'active'
            ? await pauseScheduledTask(workspaceId, task.id)
            : await resumeScheduledTask(workspaceId, task.id);
        if (workspaceGenRef.current === gen) {
          setItems((prev) => prev.map((item) => (item.id === task.id ? updated : item)));
        }
        return updated;
      } finally {
        if (workspaceGenRef.current === gen) {
          setTaskBusy(task.id, false);
        }
      }
    },
    [setTaskBusy, workspaceId],
  );

  const triggerRunNow = useCallback(
    async (taskId: string) => {
      if (workspaceId === null) {
        throw new Error('Pilih workspace terlebih dahulu.');
      }
      const gen = workspaceGenRef.current;
      setTaskBusy(taskId, true);
      try {
        const run = await runScheduledTaskNow(workspaceId, taskId);
        if (workspaceGenRef.current === gen) {
          setItems((prev) =>
            prev.map((item) =>
              item.id === taskId ? { ...item, last_status: run.status } : item,
            ),
          );
        }
        return run;
      } finally {
        if (workspaceGenRef.current === gen) {
          setTaskBusy(taskId, false);
        }
      }
    },
    [setTaskBusy, workspaceId],
  );

  const removeTask = useCallback(
    async (taskId: string): Promise<void> => {
      if (workspaceId === null) {
        throw new Error('Pilih workspace terlebih dahulu.');
      }
      const gen = workspaceGenRef.current;
      setTaskBusy(taskId, true);
      try {
        await deleteScheduledTask(workspaceId, taskId);
        if (workspaceGenRef.current === gen) {
          setItems((prev) => prev.filter((item) => item.id !== taskId));
        }
      } finally {
        if (workspaceGenRef.current === gen) {
          setTaskBusy(taskId, false);
        }
      }
    },
    [setTaskBusy, workspaceId],
  );

  return {
    items,
    showSkeleton,
    isRefreshing,
    loadError,
    busyTaskIds,
    refresh,
    createTask,
    editTask,
    togglePause,
    triggerRunNow,
    removeTask,
  };
}
