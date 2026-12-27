import {
  ActivityIcon,
  CheckSquareIcon,
  FolderIcon,
  MailIcon,
  MessageSquareIcon,
  SlidersHorizontalIcon,
  type LucideIcon,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { DashboardWidgetFrame } from '@/features/dashboard/components/dashboard-widget-frame';
import { DashboardWidgetMenu } from '@/features/dashboard/components/dashboard-widget-menu';
import type { DashboardActivity, DashboardRange } from '@/features/dashboard/types/schema';
import {
  formatActivityLabel,
  formatRelativeTimeId,
} from '@/features/dashboard/utils/dashboard-formatters';
import { cn } from '@/lib/utils';

export interface DashboardActivityFeedProps {
  readonly items: readonly DashboardActivity[];
  readonly interactive?: boolean | undefined;
  readonly compact?: boolean | undefined;
  readonly isLoadingData?: boolean | undefined;
  readonly now?: Date | undefined;
  readonly range?: DashboardRange | undefined;
  readonly onRefresh?: (() => void) | undefined;
  readonly onRangeChange?: ((nextRange: DashboardRange) => void) | undefined;
  readonly onHideWidget?: (() => void) | undefined;
}

const ACTIVITY_LOADING_ROWS = [0, 1, 2] as const;

function resolveActivityIcon(entityType: string): LucideIcon {
  switch (entityType) {
    case 'action_draft':
      return CheckSquareIcon;
    case 'context_file':
      return FolderIcon;
    case 'conversation':
      return MessageSquareIcon;
    case 'gmail_connection':
      return MailIcon;
    case 'skill':
    case 'workspace':
      return SlidersHorizontalIcon;
    default:
      return ActivityIcon;
  }
}

export function DashboardActivityFeed({
  items,
  interactive = false,
  compact = false,
  isLoadingData = false,
  now,
  range,
  onRefresh,
  onRangeChange,
  onHideWidget,
}: DashboardActivityFeedProps) {
  return (
    <DashboardWidgetFrame interactive={interactive}>
      <div className={cn('flex h-full min-h-0 flex-col', compact ? 'gap-2.5 p-3' : 'gap-3 p-4')}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-foreground">Aktivitas Terbaru</h2>
            <p className="truncate text-xs text-muted-foreground">
              Riwayat kejadian operasional pada workspace aktif.
            </p>
          </div>
          <DashboardWidgetMenu
            label="Aktivitas Terbaru"
            range={range}
            onRefresh={onRefresh}
            onRangeChange={onRangeChange}
            onHideWidget={onHideWidget}
            alwaysVisible={compact}
          />
        </div>

        <div className="scrollbar-thin flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5">
          {isLoadingData ? (
            <ul
              className="divide-y divide-border"
              aria-busy="true"
              aria-label="Memuat aktivitas terbaru"
            >
              {ACTIVITY_LOADING_ROWS.map((row) => (
                <li key={row} className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-1">
                  <Skeleton className="size-8 shrink-0 rounded-md motion-reduce:animate-none" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Skeleton className="h-3.5 w-3/5 rounded-sm motion-reduce:animate-none" />
                    <Skeleton className="h-2.5 w-20 rounded-sm motion-reduce:animate-none" />
                  </div>
                </li>
              ))}
            </ul>
          ) : items.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border px-4 py-6 text-center">
              <ActivityIcon className="size-5 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">Belum ada aktivitas</p>
              <p className="text-xs text-muted-foreground">
                Mulai percakapan di Chat AI atau unggah berkas untuk mencatat jejak aktivitas.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => {
                const Icon = resolveActivityIcon(item.entity_type);
                return (
                  <li key={item.id} className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-1">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-foreground">
                        {formatActivityLabel(item.entity_type, item.event)}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {formatRelativeTimeId(item.created_at, now)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </DashboardWidgetFrame>
  );
}
