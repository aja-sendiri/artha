import {
  ClockIcon,
  HistoryIcon,
  MoreHorizontalIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  Trash2Icon,
  ZapIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ScheduledTaskResource } from '@/features/scheduled-tasks/types/schema';
import { formatScheduleSummary } from '@/features/scheduled-tasks/utils/schedule-presets';

export interface ScheduledTaskCardProps {
  readonly task: ScheduledTaskResource;
  readonly isBusy: boolean;
  readonly onRunNow: (task: ScheduledTaskResource) => void;
  readonly onTogglePause: (task: ScheduledTaskResource) => void;
  readonly onViewRuns: (task: ScheduledTaskResource) => void;
  readonly onEdit: (task: ScheduledTaskResource) => void;
  readonly onDelete: (task: ScheduledTaskResource) => void;
}

export function ScheduledTaskCard({
  task,
  isBusy,
  onRunNow,
  onTogglePause,
  onViewRuns,
  onEdit,
  onDelete,
}: ScheduledTaskCardProps) {
  const isActive = task.status === 'active';
  const canToggle = task.status === 'active' || task.status === 'paused' || task.status === 'error';

  return (
    <article className="group relative hidden rounded-xl border border-border bg-card p-4 shadow-none transition-colors duration-150 hover:border-foreground/20 motion-reduce:transition-none md:block">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <button
            type="button"
            onClick={() => onViewRuns(task)}
            className="cursor-pointer truncate text-left text-base font-semibold text-foreground outline-none transition-colors duration-150 group-hover:text-primary after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset motion-reduce:transition-none"
          >
            {task.name}
          </button>

          <p className="line-clamp-1 text-sm text-muted-foreground">
            {task.description !== '' ? task.description : task.prompt}
          </p>

          <div className="flex items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
            <ClockIcon className="size-3.5 shrink-0" />
            <span>{formatScheduleSummary(task)}</span>
          </div>
        </div>

        <div className="relative z-10 flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={() => onRunNow(task)}
            className="cursor-pointer disabled:cursor-not-allowed"
          >
            <ZapIcon className="mr-1.5 size-3.5" />
            Jalankan
          </Button>

          {canToggle && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isBusy}
              onClick={() => onTogglePause(task)}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              {isActive ? (
                <>
                  <PauseIcon className="mr-1.5 size-3.5" />
                  Jeda
                </>
              ) : (
                <>
                  <PlayIcon className="mr-1.5 size-3.5" />
                  Aktifkan
                </>
              )}
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Aksi untuk ${task.name}`}
                className="size-9 cursor-pointer"
              >
                <MoreHorizontalIcon className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={() => onViewRuns(task)} className="cursor-pointer">
                <HistoryIcon className="mr-2 size-4" />
                Riwayat eksekusi
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onEdit(task)} className="cursor-pointer">
                <PencilIcon className="mr-2 size-4" />
                Edit jadwal
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(task)}
                className="cursor-pointer"
              >
                <Trash2Icon className="mr-2 size-4" />
                Hapus
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </article>
  );
}
