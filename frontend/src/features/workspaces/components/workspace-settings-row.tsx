import type { FormEvent } from 'react';
import { CheckIcon, EllipsisVerticalIcon, PencilIcon, StarIcon, Trash2Icon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { WorkspaceIconBadge, WorkspaceIconPicker } from '../workspace-icons';
import {
  WORKSPACE_NAME_MAX_LENGTH,
  hasWorkspaceEditChanges,
  validateWorkspaceName,
  type Workspace,
  type WorkspaceDeleteRule,
  type WorkspaceIcon,
} from '../workspaces.types';

export interface WorkspaceSettingsRowProps {
  readonly workspace: Workspace;
  readonly isActive: boolean;
  readonly isEditing: boolean;
  readonly isBusy: boolean;
  readonly deleteRule: WorkspaceDeleteRule;
  readonly editingName: string;
  readonly editingIcon: WorkspaceIcon;
  readonly editingError: string | null;
  readonly onEditingNameChange: (value: string) => void;
  readonly onEditingIconChange: (icon: WorkspaceIcon) => void;
  readonly onSubmitEdit: (event: FormEvent<HTMLFormElement>, workspace: Workspace) => void;
  readonly onCancelEdit: () => void;
  readonly onSelectActive: (workspaceId: string) => void;
  readonly onStartEdit: (workspace: Workspace) => void;
  readonly onSetDefault: (workspace: Workspace) => void;
  readonly onRequestDelete: (workspace: Workspace) => void;
}

export function WorkspaceSettingsRow({
  workspace,
  isActive,
  isEditing,
  isBusy,
  deleteRule,
  editingName,
  editingIcon,
  editingError,
  onEditingNameChange,
  onEditingIconChange,
  onSubmitEdit,
  onCancelEdit,
  onSelectActive,
  onStartEdit,
  onSetDefault,
  onRequestDelete,
}: WorkspaceSettingsRowProps) {
  const nameValidation = validateWorkspaceName(editingName);
  const hasChanges = hasWorkspaceEditChanges(workspace, editingName, editingIcon);
  const saveDisabled = isBusy || !nameValidation.ok || !hasChanges;
  const errorId = `rename-workspace-error-${workspace.id}`;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-background p-4">
      {isEditing ? (
        <form
          onSubmit={(event) => onSubmitEdit(event, workspace)}
          className="flex flex-col gap-3"
        >
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`rename-workspace-${workspace.id}`}
              className="text-xs font-medium text-muted-foreground"
            >
              Ubah nama dan ikon <em>workspace</em>
            </label>
            <Input
              id={`rename-workspace-${workspace.id}`}
              value={editingName}
              onChange={(event) => onEditingNameChange(event.target.value)}
              placeholder="Nama workspace"
              maxLength={WORKSPACE_NAME_MAX_LENGTH}
              autoFocus
              disabled={isBusy}
              aria-invalid={editingError !== null}
              aria-describedby={editingError !== null ? errorId : undefined}
              className="min-h-11 sm:min-h-9"
            />
          </div>

          <WorkspaceIconPicker
            value={editingIcon}
            onChange={onEditingIconChange}
            disabled={isBusy}
          />

          {editingError !== null ? (
            <span id={errorId} role="alert" className="text-xs text-destructive">
              {editingError}
            </span>
          ) : null}

          <div className="flex items-center gap-2">
            <Button type="submit" disabled={saveDisabled} className="min-h-11 sm:min-h-9">
              {isBusy ? 'Menyimpan...' : 'Simpan'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={onCancelEdit}
              className="min-h-11 sm:min-h-9"
            >
              Batal
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <WorkspaceIconBadge icon={workspace.icon} tone={isActive ? 'primary' : 'muted'} />
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 font-medium break-words text-foreground">{workspace.name}</span>
                {workspace.is_default ? <Badge variant="secondary">Utama</Badge> : null}
                {isActive ? <Badge>Aktif</Badge> : null}
              </div>
              {!deleteRule.allowed && deleteRule.reason !== null ? (
                <span className="text-xs text-muted-foreground">{deleteRule.reason}</span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {!isActive ? (
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                aria-label={`Gunakan ${workspace.name}`}
                onClick={() => onSelectActive(workspace.id)}
                className="hidden sm:inline-flex sm:min-h-8"
              >
                <CheckIcon className="size-4" />
                <span>Gunakan</span>
              </Button>
            ) : null}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isBusy}
                  aria-label={`Aksi untuk ${workspace.name}`}
                  className="size-11 sm:size-8"
                >
                  <EllipsisVerticalIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {!isActive ? (
                  <DropdownMenuItem
                    onSelect={() => onSelectActive(workspace.id)}
                    className="min-h-11 sm:hidden"
                  >
                    <CheckIcon />
                    Gunakan
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onSelect={() => onStartEdit(workspace)}
                  className="min-h-11 sm:min-h-9"
                >
                  <PencilIcon />
                  Ubah
                </DropdownMenuItem>
                {!workspace.is_default ? (
                  <DropdownMenuItem
                    onSelect={() => onSetDefault(workspace)}
                    className="min-h-11 sm:min-h-9"
                  >
                    <StarIcon />
                    Jadikan utama
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  variant="destructive"
                  disabled={!deleteRule.allowed}
                  onSelect={() => onRequestDelete(workspace)}
                  className="min-h-11 sm:min-h-9"
                >
                  <Trash2Icon />
                  Hapus
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      )}
    </div>
  );
}
