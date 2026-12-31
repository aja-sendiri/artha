import { EllipsisVerticalIcon, PencilIcon, StarIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { WorkspaceIconBadge } from '@/features/workspaces/components/workspace-icons';
import type { Workspace, WorkspaceDeleteRule } from '@/features/workspaces/types/workspaces.types';

export interface WorkspaceSettingsRowProps {
  readonly workspace: Workspace;
  readonly isActive: boolean;
  readonly isBusy: boolean;
  readonly deleteRule: WorkspaceDeleteRule;
  readonly onSelectActive: (workspaceId: string) => void;
  readonly onStartEdit: (workspace: Workspace) => void;
  readonly onSetDefault: (workspace: Workspace) => void;
  readonly onRequestDelete: (workspace: Workspace) => void;
}

export function WorkspaceSettingsRow({
  workspace,
  isActive,
  isBusy,
  deleteRule,
  onSelectActive,
  onStartEdit,
  onSetDefault,
  onRequestDelete,
}: WorkspaceSettingsRowProps) {
  return (
    <div
      className={cn(
        'group flex items-center justify-between gap-2 rounded-lg border transition-colors',
        isActive
          ? 'border-ring bg-primary/5 ring-1 ring-ring/30 dark:bg-primary/10'
          : 'border-border bg-background hover:bg-accent/50',
      )}
    >
      <button
        type="button"
        disabled={isBusy}
        aria-pressed={isActive}
        aria-label={`Pilih workspace ${workspace.name}`}
        onClick={() => {
          if (!isActive) {
            onSelectActive(workspace.id);
          }
        }}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-3 rounded-l-lg p-4 text-left outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset',
          isBusy ? 'cursor-not-allowed opacity-50' : isActive ? 'cursor-default' : 'cursor-pointer',
        )}
      >
        <WorkspaceIconBadge
          icon={workspace.icon}
          tone={isActive ? 'primary' : 'muted'}
          className={
            isActive ? undefined : 'bg-transparent transition-colors group-hover:text-primary'
          }
        />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="min-w-0 font-medium break-words text-foreground transition-colors group-hover:text-primary">
            {workspace.name}
          </span>
          {!deleteRule.allowed && deleteRule.reason !== null ? (
            <span className="text-xs text-muted-foreground">{deleteRule.reason}</span>
          ) : null}
        </div>
      </button>

      <div className="shrink-0 pr-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={isBusy}
              aria-label={`Aksi untuk ${workspace.name}`}
              className="relative size-7 cursor-pointer rounded-full before:absolute before:-inset-2 group-hover:text-primary hover:bg-primary/10 hover:text-primary aria-expanded:bg-primary/10 aria-expanded:text-primary sm:before:hidden dark:group-hover:text-primary dark:hover:bg-primary/15 dark:hover:text-primary dark:aria-expanded:bg-primary/15 dark:aria-expanded:text-primary"
            >
              <EllipsisVerticalIcon className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => onStartEdit(workspace)}
              className="min-h-11 text-xs sm:min-h-9"
            >
              <PencilIcon />
              Ubah
            </DropdownMenuItem>
            {!workspace.is_default ? (
              <DropdownMenuItem
                onSelect={() => onSetDefault(workspace)}
                className="min-h-11 text-xs sm:min-h-9"
              >
                <StarIcon />
                Jadikan utama
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              variant="destructive"
              disabled={!deleteRule.allowed}
              onSelect={() => onRequestDelete(workspace)}
              className="min-h-11 text-xs sm:min-h-9"
            >
              <Trash2Icon />
              Hapus
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
