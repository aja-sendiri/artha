import {
  AlertCircleIcon,
  CheckCircle2Icon,
  CircleIcon,
  Loader2Icon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  TaskPlanItem,
  TaskPlanSnapshot,
  TaskPlanStatus,
} from '@/features/chat/types/schema';
import { getTaskPlanProgress } from '@/features/chat/utils/chat-trace-timeline';

export interface ChatTraceTaskPlanProps {
  readonly taskPlan: TaskPlanSnapshot;
  readonly isRunning?: boolean;
}

const STATUS_LABELS: Record<TaskPlanStatus, string> = {
  pending: 'Menunggu',
  in_progress: 'Berjalan',
  completed: 'Selesai',
  blocked: 'Terhambat',
};

function TaskPlanStatusIcon({
  status,
  isRunning,
}: {
  readonly status: TaskPlanStatus;
  readonly isRunning: boolean;
}) {
  if (status === 'completed') {
    return (
      <CheckCircle2Icon
        className="mt-0.5 size-3.5 shrink-0 text-primary"
        aria-hidden="true"
      />
    );
  }
  if (status === 'blocked') {
    return (
      <AlertCircleIcon
        className="mt-0.5 size-3.5 shrink-0 text-destructive"
        aria-hidden="true"
      />
    );
  }
  if (status === 'in_progress') {
    return (
      <Loader2Icon
        className={cn(
          'mt-0.5 size-3.5 shrink-0',
          isRunning
            ? 'animate-spin text-primary motion-reduce:animate-none'
            : 'text-muted-foreground',
        )}
        aria-hidden="true"
      />
    );
  }
  return (
    <CircleIcon
      className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
      aria-hidden="true"
    />
  );
}

function getStatusLabelClassName(status: TaskPlanStatus): string {
  if (status === 'completed') {
    return 'text-primary';
  }
  if (status === 'blocked') {
    return 'text-destructive';
  }
  return 'text-muted-foreground';
}

function TaskPlanRow({
  item,
  isRunning,
}: {
  readonly item: TaskPlanItem;
  readonly isRunning: boolean;
}) {
  const statusLabel = STATUS_LABELS[item.status];
  const note =
    typeof item.note === 'string' && item.note.trim() !== ''
      ? item.note.trim()
      : null;

  return (
    <li className="flex items-start gap-2 text-xs">
      <TaskPlanStatusIcon status={item.status} isRunning={isRunning} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <span
            className={cn(
              'min-w-0 flex-1 leading-snug break-words',
              item.status === 'blocked' ? 'text-destructive' : 'text-foreground',
            )}
          >
            {item.title}
          </span>
          <span
            className={cn(
              'shrink-0 text-[11px] leading-snug',
              getStatusLabelClassName(item.status),
            )}
          >
            <span className="sr-only">Status: </span>
            {statusLabel}
          </span>
        </div>
        {note !== null ? (
          <p className="mt-0.5 text-[11px] leading-snug break-words text-muted-foreground">
            {note}
          </p>
        ) : null}
      </div>
    </li>
  );
}

export function ChatTraceTaskPlan({
  taskPlan,
  isRunning = true,
}: ChatTraceTaskPlanProps) {
  if (taskPlan.items.length === 0) {
    return null;
  }

  const progress = getTaskPlanProgress(taskPlan);
  const summary =
    typeof taskPlan.summary === 'string' && taskPlan.summary.trim() !== ''
      ? taskPlan.summary.trim()
      : null;

  return (
    <section
      aria-label="Rencana Kerja"
      className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-2"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-foreground">Rencana Kerja</h3>
        <span className="shrink-0 rounded-sm border border-border bg-card px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums">
          {progress.completed}/{progress.total} selesai
        </span>
      </div>
      {summary !== null ? (
        <p className="text-[11px] leading-snug break-words text-muted-foreground">
          {summary}
        </p>
      ) : null}
      <ol aria-label="Daftar sub-tugas rencana kerja" className="flex flex-col gap-1.5">
        {taskPlan.items.map((item) => (
          <TaskPlanRow key={item.id} item={item} isRunning={isRunning} />
        ))}
      </ol>
    </section>
  );
}
