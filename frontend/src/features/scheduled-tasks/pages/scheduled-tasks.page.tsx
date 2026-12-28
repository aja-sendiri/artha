import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlusIcon, RefreshCwIcon } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmActionDialog } from '@/components/custom/confirm-action-dialog';
import { DataTabs, type DataTabItem } from '@/components/custom/data-tabs';
import { PageHeader } from '@/components/custom/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ScheduledTaskCard } from '@/features/scheduled-tasks/components/scheduled-task-card';
import { ScheduledTaskFormDialog } from '@/features/scheduled-tasks/components/scheduled-task-form-dialog';
import { ScheduledTaskMobileCard } from '@/features/scheduled-tasks/components/scheduled-task-mobile-card';
import { ScheduledTaskRunsSheet } from '@/features/scheduled-tasks/components/scheduled-task-runs-sheet';
import {
  ScheduledTasksEmptyState,
  ScheduledTasksLoadingSkeleton,
} from '@/features/scheduled-tasks/components/scheduled-task-states';
import { useScheduledTaskRuns } from '@/features/scheduled-tasks/hooks/useScheduledTaskRuns';
import { useScheduledTasks } from '@/features/scheduled-tasks/hooks/useScheduledTasks';
import type {
  CreateScheduledTaskPayload,
  ScheduledTaskResource,
  ScheduledTaskStatus,
} from '@/features/scheduled-tasks/types/schema';
import { countTasksByStatus } from '@/features/scheduled-tasks/utils/schedule-presets';
import { listSkills, type SkillResource } from '@/features/skills';
import { useWorkspace } from '@/features/workspaces';

type TaskFilterValue = 'all' | ScheduledTaskStatus;

export function ScheduledTasksPage() {
  const { activeWorkspaceId } = useWorkspace();
  const {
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
  } = useScheduledTasks(activeWorkspaceId);

  const [statusFilter, setStatusFilter] = useState<TaskFilterValue>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ScheduledTaskResource | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScheduledTaskResource | null>(null);
  const [selectedTaskIdForRuns, setSelectedTaskIdForRuns] = useState<string | null>(null);
  const [skillsState, setSkillsState] = useState<{
    readonly workspaceId: string | null;
    readonly list: SkillResource[];
  }>({ workspaceId: null, list: [] });

  const selectedTaskForRuns = useMemo(
    () =>
      selectedTaskIdForRuns !== null
        ? (items.find((item) => item.id === selectedTaskIdForRuns) ?? null)
        : null,
    [items, selectedTaskIdForRuns],
  );

  const runsState = useScheduledTaskRuns(activeWorkspaceId, selectedTaskForRuns?.id ?? null);

  useEffect(() => {
    if (activeWorkspaceId === null) {
      return;
    }
    const controller = new AbortController();
    void listSkills({ workspaceId: activeWorkspaceId, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setSkillsState({ workspaceId: activeWorkspaceId, list: res.items });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSkillsState({ workspaceId: activeWorkspaceId, list: [] });
        }
      });
    return () => {
      controller.abort();
    };
  }, [activeWorkspaceId]);

  const skills = useMemo(
    () => (skillsState.workspaceId === activeWorkspaceId ? skillsState.list : []),
    [activeWorkspaceId, skillsState],
  );

  const counts = useMemo(() => countTasksByStatus(items), [items]);
  const filterTabs = useMemo<readonly DataTabItem<TaskFilterValue>[]>(
    () => [
      { value: 'all', label: 'Semua', count: counts.all },
      { value: 'active', label: 'Aktif', count: counts.active },
      { value: 'paused', label: 'Dijeda', count: counts.paused },
      { value: 'completed', label: 'Selesai', count: counts.completed },
      { value: 'error', label: 'Perlu Perhatian', count: counts.error },
    ],
    [counts],
  );

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') return items;
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  const handleOpenCreate = useCallback(() => {
    setEditingTask(null);
    setFormOpen(true);
  }, []);

  const handleOpenEdit = useCallback((task: ScheduledTaskResource) => {
    setEditingTask(task);
    setFormOpen(true);
  }, []);

  const handleFormSubmit = useCallback(
    async (payload: CreateScheduledTaskPayload) => {
      setIsSubmitting(true);
      try {
        if (editingTask !== null) {
          await editTask(editingTask.id, payload);
          toast.success('Jadwal berhasil diperbarui.');
        } else {
          await createTask(payload);
          toast.success('Jadwal baru berhasil dibuat.');
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [createTask, editTask, editingTask],
  );

  const handleRunNow = useCallback(
    async (task: ScheduledTaskResource) => {
      try {
        await triggerRunNow(task.id);
        toast.success(`"${task.name}" dimasukkan ke antrean.`);
        if (selectedTaskIdForRuns === task.id) {
          void runsState.refresh();
        } else {
          setSelectedTaskIdForRuns(task.id);
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Gagal menjalankan jadwal.');
      }
    },
    [runsState, selectedTaskIdForRuns, triggerRunNow],
  );

  const handleTogglePause = useCallback(
    async (task: ScheduledTaskResource) => {
      try {
        const updated = await togglePause(task);
        toast.success(updated.status === 'paused' ? 'Jadwal dijeda.' : 'Jadwal diaktifkan kembali.');
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Gagal mengubah status jadwal.');
      }
    },
    [togglePause],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (deleteTarget === null) return;
    try {
      await removeTask(deleteTarget.id);
      if (selectedTaskIdForRuns === deleteTarget.id) {
        setSelectedTaskIdForRuns(null);
      }
      toast.success('Jadwal dihapus.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus jadwal.');
    } finally {
      setDeleteTarget(null);
    }
  }, [deleteTarget, removeTask, selectedTaskIdForRuns]);

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
      <PageHeader
        title="Otomasi"
        description="Atur eksekusi berkala agen AI. Semua draf aksi tetap menunggu persetujuan Anda."
        trailing={
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={activeWorkspaceId === null || showSkeleton || isRefreshing}
              onClick={() => void refresh()}
              aria-label="Muat ulang daftar jadwal"
              className="size-11 cursor-pointer disabled:cursor-not-allowed md:size-9"
            >
              <RefreshCwIcon className={`size-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </Button>
            <Button
              type="button"
              disabled={activeWorkspaceId === null}
              onClick={handleOpenCreate}
              className="min-h-11 cursor-pointer disabled:cursor-not-allowed md:min-h-9"
            >
              <PlusIcon className="mr-1.5 size-4" />
              Jadwal Baru
            </Button>
          </>
        }
      />

      <DataTabs<TaskFilterValue>
        tabs={filterTabs}
        value={statusFilter}
        onValueChange={setStatusFilter}
      >
        {loadError !== null && !showSkeleton && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        )}

        {showSkeleton ? (
          <ScheduledTasksLoadingSkeleton />
        ) : filteredItems.length === 0 ? (
          <ScheduledTasksEmptyState
            isFiltered={statusFilter !== 'all'}
            onResetFilter={() => setStatusFilter('all')}
            onCreateNew={handleOpenCreate}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {filteredItems.map((task) => {
              const isBusy = busyTaskIds.has(task.id);
              return (
                <div key={task.id}>
                  <ScheduledTaskCard
                    task={task}
                    isBusy={isBusy}
                    onRunNow={(t) => void handleRunNow(t)}
                    onTogglePause={(t) => void handleTogglePause(t)}
                    onViewRuns={(t) => setSelectedTaskIdForRuns(t.id)}
                    onEdit={handleOpenEdit}
                    onDelete={setDeleteTarget}
                  />
                  <ScheduledTaskMobileCard
                    task={task}
                    isBusy={isBusy}
                    onRunNow={(t) => void handleRunNow(t)}
                    onTogglePause={(t) => void handleTogglePause(t)}
                    onViewRuns={(t) => setSelectedTaskIdForRuns(t.id)}
                    onEdit={handleOpenEdit}
                    onDelete={setDeleteTarget}
                  />
                </div>
              );
            })}
          </div>
        )}
      </DataTabs>

      <ScheduledTaskFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingTask={editingTask}
        skills={skills}
        isSubmitting={isSubmitting}
        onSubmit={handleFormSubmit}
      />

      <ScheduledTaskRunsSheet
        open={selectedTaskForRuns !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTaskIdForRuns(null);
        }}
        task={selectedTaskForRuns}
        runs={runsState.runs}
        total={runsState.total}
        isLoading={runsState.isLoading}
        error={runsState.error}
        onRefresh={() => void runsState.refresh()}
      />

      <ConfirmActionDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus jadwal ini?"
        description={`Jadwal "${deleteTarget?.name ?? ''}" dan antrean yang belum berjalan akan dihapus permanen.`}
        confirmLabel="Hapus jadwal"
        variant="destructive"
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
