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

export interface ScheduledTaskMobileCardProps {
  readonly task: ScheduledTaskResource;
  readonly isBusy: boolean;
  readonly onRunNow: (task: ScheduledTaskResource) => void;
  readonly onTogglePause: (task: ScheduledTaskResource) => void;
  readonly onViewRuns: (task: ScheduledTaskResource) => void;
  readonly onEdit: (task: ScheduledTaskResource) => void;
  readonly onDelete: (task: ScheduledTaskResource) => void;
}

export function ScheduledTaskMobileCard({
  task,
  isBusy,
  onRunNow,
  onTogglePause,
  onViewRuns,
  onEdit,
  onDelete,
}: ScheduledTaskMobileCardProps) {
  const isActive = task.status === 'active';
  const canToggle = task.status === 'active' || task.status === 'paused' || task.status === 'error';

  return (
    <article className="group relative flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-none transition-colors duration-150 hover:border-foreground/20 motion-reduce:transition-none md:hidden">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <button
            type="button"
            onClick={() => onViewRuns(task)}
            className="w-full cursor-pointer truncate text-left text-base font-semibold text-foreground outline-none transition-colors duration-150 group-hover:text-primary after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset motion-reduce:transition-none"
          >
            {task.name}
          </button>
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {task.description !== '' ? task.description : task.prompt}
          </p>
          <div className="flex items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
            <ClockIcon className="size-3.5 shrink-0" />
            <span>{formatScheduleSummary(task)}</span>
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Aksi untuk ${task.name}`}
              className="relative z-10 size-11 shrink-0 cursor-pointer"
            >
              <MoreHorizontalIcon className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => onViewRuns(task)} className="min-h-11 cursor-pointer">
              <HistoryIcon className="mr-2 size-4" />
              Riwayat eksekusi
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onEdit(task)} className="min-h-11 cursor-pointer">
              <PencilIcon className="mr-2 size-4" />
              Edit jadwal
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onDelete(task)}
              className="min-h-11 cursor-pointer"
            >
              <Trash2Icon className="mr-2 size-4" />
              Hapus
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="relative z-10 grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={isBusy}
          onClick={() => onRunNow(task)}
          className="min-h-11 w-full cursor-pointer disabled:cursor-not-allowed"
        >
          <ZapIcon className="mr-1.5 size-4" />
          Jalankan
        </Button>
        {canToggle ? (
          <Button
            type="button"
            variant="secondary"
            disabled={isBusy}
            onClick={() => onTogglePause(task)}
            className="min-h-11 w-full cursor-pointer disabled:cursor-not-allowed"
          >
            {isActive ? (
              <>
                <PauseIcon className="mr-1.5 size-4" />
                Jeda
              </>
            ) : (
              <>
                <PlayIcon className="mr-1.5 size-4" />
                Aktifkan
              </>
            )}
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            onClick={() => onViewRuns(task)}
            className="min-h-11 w-full cursor-pointer"
          >
            <HistoryIcon className="mr-1.5 size-4" />
            Riwayat
          </Button>
        )}
      </div>
    </article>
  );
}
