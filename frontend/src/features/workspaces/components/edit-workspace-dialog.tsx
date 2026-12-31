import type { FormEvent } from 'react';
import { AppModal } from '@/components/custom/app-modal';
import { FieldLabel } from '@/components/custom/field-label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { WorkspaceIconPicker } from '@/features/workspaces/components/workspace-icons';
import {
  WORKSPACE_NAME_MAX_LENGTH,
  hasWorkspaceEditChanges,
  validateWorkspaceName,
  type Workspace,
  type WorkspaceIcon,
} from '@/features/workspaces/types/workspaces.types';

export interface EditWorkspaceDialogProps {
  readonly workspace: Workspace | null;
  readonly isBusy: boolean;
  readonly editingName: string;
  readonly editingIcon: WorkspaceIcon;
  readonly editingError: string | null;
  readonly onEditingNameChange: (value: string) => void;
  readonly onEditingIconChange: (icon: WorkspaceIcon) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>, workspace: Workspace) => void;
  readonly onCancel: () => void;
}

export function EditWorkspaceDialog({
  workspace,
  isBusy,
  editingName,
  editingIcon,
  editingError,
  onEditingNameChange,
  onEditingIconChange,
  onSubmit,
  onCancel,
}: EditWorkspaceDialogProps) {
  const nameValidation = validateWorkspaceName(editingName);
  const hasChanges =
    workspace !== null && hasWorkspaceEditChanges(workspace, editingName, editingIcon);
  const saveDisabled = isBusy || !nameValidation.ok || !hasChanges;
  const inputId = workspace !== null ? `rename-workspace-${workspace.id}` : 'rename-workspace';
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  return (
    <AppModal
      open={workspace !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isBusy) {
          onCancel();
        }
      }}
      title="Ubah Workspace"
      description="Perbarui nama dan ikon workspace."
      onSubmit={(event) => {
        if (workspace !== null) {
          onSubmit(event, workspace);
        }
      }}
      confirmLabel={isBusy ? 'Menyimpan...' : 'Simpan'}
      confirmDisabled={saveDisabled}
      cancelDisabled={isBusy}
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <FieldLabel htmlFor={inputId} required>
            Nama workspace
          </FieldLabel>
          <span id={hintId} className="text-xs text-muted-foreground tabular-nums">
            {editingName.length}/{WORKSPACE_NAME_MAX_LENGTH}
            <span className="sr-only"> karakter</span>
          </span>
        </div>
        <Input
          id={inputId}
          value={editingName}
          onChange={(event) => onEditingNameChange(event.target.value)}
          placeholder="cth. Toko Kopi Senja"
          maxLength={WORKSPACE_NAME_MAX_LENGTH}
          autoComplete="off"
          disabled={isBusy}
          aria-invalid={editingError !== null}
          aria-describedby={editingError !== null ? `${hintId} ${errorId}` : hintId}
          className="min-h-11 rounded-md sm:min-h-9"
        />
      </div>

      <WorkspaceIconPicker value={editingIcon} onChange={onEditingIconChange} disabled={isBusy} />

      {editingError !== null ? (
        <Alert id={errorId} variant="destructive">
          <AlertDescription>{editingError}</AlertDescription>
        </Alert>
      ) : null}
    </AppModal>
  );
}
