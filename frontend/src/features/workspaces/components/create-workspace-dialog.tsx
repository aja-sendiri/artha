import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { AppModal } from '@/components/custom/app-modal';
import { FieldLabel } from '@/components/custom/field-label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { ApiError } from '@/lib/api-client';
import { useWorkspace } from '@/features/workspaces/hooks/workspace-context-value';
import { WorkspaceIconPicker } from '@/features/workspaces/components/workspace-icons';
import {
  DEFAULT_WORKSPACE_ICON,
  WORKSPACE_NAME_MAX_LENGTH,
  validateWorkspaceName,
  type Workspace,
  type WorkspaceIcon,
} from '@/features/workspaces/types/workspaces.types';

export interface CreateWorkspaceDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCreated?: (workspace: Workspace) => void;
}

export function CreateWorkspaceDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateWorkspaceDialogProps) {
  const { createWorkspace } = useWorkspace();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<WorkspaceIcon>(DEFAULT_WORKSPACE_ICON);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (submitting) {
      return;
    }
    if (!nextOpen) {
      setName('');
      setIcon(DEFAULT_WORKSPACE_ICON);
      setErrorMessage(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      return;
    }

    const validation = validateWorkspaceName(name);
    if (!validation.ok) {
      setErrorMessage(validation.error);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const created = await createWorkspace(validation.name, icon);
      toast.success('Workspace berhasil dibuat', {
        description: created.name,
      });
      setName('');
      setIcon(DEFAULT_WORKSPACE_ICON);
      setErrorMessage(null);
      onOpenChange(false);
      onCreated?.(created);
    } catch (error: unknown) {
      const message =
        error instanceof ApiError && error.message.trim() !== ''
          ? error.message
          : 'Gagal membuat workspace baru. Silakan coba lagi.';
      setErrorMessage(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppModal
      open={open}
      onOpenChange={handleOpenChange}
      title="Tambah Workspace"
      description="Kelola usaha lain secara terpisah."
      onSubmit={(event) => void handleSubmit(event)}
      confirmLabel={submitting ? 'Menyimpan...' : 'Buat Workspace'}
      confirmDisabled={submitting}
      cancelDisabled={submitting}
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <FieldLabel htmlFor="create-workspace-name" required>
            Nama workspace
          </FieldLabel>
          <span
            id="create-workspace-name-hint"
            className="text-xs text-muted-foreground tabular-nums"
          >
            {name.length}/{WORKSPACE_NAME_MAX_LENGTH}
            <span className="sr-only"> karakter</span>
          </span>
        </div>
        <Input
          id="create-workspace-name"
          name="workspace_name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (errorMessage !== null) {
              setErrorMessage(null);
            }
          }}
          placeholder="cth. Toko Kopi Senja"
          maxLength={WORKSPACE_NAME_MAX_LENGTH}
          autoComplete="off"
          disabled={submitting}
          aria-invalid={errorMessage !== null}
          aria-describedby={
            errorMessage !== null
              ? 'create-workspace-name-hint create-workspace-name-error'
              : 'create-workspace-name-hint'
          }
          className="min-h-11 rounded-md sm:min-h-9"
        />
      </div>

      <WorkspaceIconPicker value={icon} onChange={setIcon} disabled={submitting} />

      {errorMessage !== null ? (
        <Alert id="create-workspace-name-error" variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
    </AppModal>
  );
}
