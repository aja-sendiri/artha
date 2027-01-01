import { PlusIcon, RefreshCwIcon } from 'lucide-react';
import { ConfirmActionDialog } from '@/components/custom/confirm-action-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useWorkspaceSettings } from '@/features/workspaces/hooks/useWorkspaceSettings';
import { canDeleteWorkspace } from '@/features/workspaces/types/workspaces.types';
import { CreateWorkspaceDialog } from '@/features/workspaces/components/create-workspace-dialog';
import { EditWorkspaceDialog } from '@/features/workspaces/components/edit-workspace-dialog';
import { WorkspaceSettingsRow } from '@/features/workspaces/components/workspace-settings-row';

export function WorkspaceSettingsSection() {
  const {
    workspaces,
    activeWorkspaceId,
    loading,
    error,
    createOpen,
    setCreateOpen,
    editingId,
    editingName,
    editingIcon,
    editingError,
    busyId,
    deleteTarget,
    setDeleteTarget,
    selectActive,
    refresh,
    startEdit,
    cancelEdit,
    handleEditingNameChange,
    handleEditingIconChange,
    submitEdit,
    handleSetDefault,
    handleConfirmDelete,
  } = useWorkspaceSettings();

  const editingWorkspace = workspaces.find((item) => item.id === editingId) ?? null;

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1">
            <CardTitle>
              Daftar Workspace
            </CardTitle>
            <CardDescription>
              Satu workspace untuk satu usaha atau cabang. Datanya terpisah satu sama lain.
            </CardDescription>
          </div>
          <Button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="relative shrink-0 self-start text-xs before:absolute before:inset-x-0 before:-inset-y-1.5 sm:self-auto sm:text-sm sm:before:hidden"
          >
            <PlusIcon className="size-3.5 sm:size-4" />
            <span>Tambah Workspace</span>
          </Button>
        </CardHeader>

        <CardContent className="flex flex-col gap-3">
          {error !== null ? (
            <Alert variant="destructive">
              <AlertTitle>Gagal memuat workspace</AlertTitle>
              <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>{error}</span>
                <Button
                  type="button"
                  variant="outline"
                  onClick={refresh}
                  className="min-h-11 sm:min-h-8"
                >
                  <RefreshCwIcon className="size-4" />
                  <span>Muat ulang</span>
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}

          {loading && workspaces.length === 0 ? (
            <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat daftar workspace">
              {[0, 1].map((index) => (
                <div
                  key={index}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Skeleton className="size-9 shrink-0 rounded-lg motion-reduce:animate-none" />
                    <div className="flex flex-1 flex-col gap-1.5">
                      <Skeleton className="h-4 w-36 rounded-sm motion-reduce:animate-none" />
                      <Skeleton className="h-3 w-24 rounded-sm motion-reduce:animate-none" />
                    </div>
                  </div>
                  <Skeleton className="h-8 w-20 shrink-0 rounded-md motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          ) : null}

          {!loading && error === null && workspaces.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Belum ada workspace terdaftar. Tambahkan workspace pertama Anda
              untuk mulai mengelola operasional.
            </div>
          ) : null}

          {workspaces.map((workspace) => (
            <WorkspaceSettingsRow
              key={workspace.id}
              workspace={workspace}
              isActive={workspace.id === activeWorkspaceId}
              isBusy={busyId === workspace.id}
              deleteRule={canDeleteWorkspace(workspaces, workspace)}
              onSelectActive={selectActive}
              onStartEdit={startEdit}
              onSetDefault={handleSetDefault}
              onRequestDelete={setDeleteTarget}
            />
          ))}
        </CardContent>
      </Card>

      <CreateWorkspaceDialog open={createOpen} onOpenChange={setCreateOpen} />

      <EditWorkspaceDialog
        workspace={editingWorkspace}
        isBusy={editingWorkspace !== null && busyId === editingWorkspace.id}
        editingName={editingName}
        editingIcon={editingIcon}
        editingError={editingError}
        onEditingNameChange={handleEditingNameChange}
        onEditingIconChange={handleEditingIconChange}
        onSubmit={submitEdit}
        onCancel={cancelEdit}
      />

      <ConfirmActionDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
        title="Hapus workspace ini?"
        description={
          deleteTarget !== null
            ? `Workspace "${deleteTarget.name}" beserta seluruh data terkait di dalamnya akan dihapus permanen.`
            : 'Workspace ini akan dihapus permanen.'
        }
        confirmLabel="Hapus Workspace"
        variant="destructive"
        onConfirm={handleConfirmDelete}
      />
    </>
  );
}
