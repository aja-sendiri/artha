import { ArrowRightIcon, CheckCircle2Icon } from 'lucide-react';
import { Link } from 'react-router';
import { StatusBadge, type SemanticStatus } from '@/components/custom/status-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  formatRupiahId,
  resolveCanonicalActionLabel,
  type ApprovalStatus,
} from '@/features/approvals';
import { DashboardWidgetFrame } from '@/features/dashboard/components/dashboard-widget-frame';
import { DashboardWidgetMenu } from '@/features/dashboard/components/dashboard-widget-menu';
import type { DashboardDraftPreview, DashboardRange } from '@/features/dashboard/types/schema';
import { formatRelativeTimeId } from '@/features/dashboard/utils/dashboard-formatters';
import { cn } from '@/lib/utils';

function mapApprovalToSemanticStatus(status: ApprovalStatus): SemanticStatus {
  switch (status) {
    case 'pending_review':
      return 'pending';
    case 'approved':
      return 'approved';
    case 'executing':
      return 'executing';
    case 'rejected':
      return 'rejected';
    case 'executed':
      return 'completed';
    case 'failed':
      return 'failed';
  }
}

export interface DashboardDraftListProps {
  readonly items: readonly DashboardDraftPreview[];
  readonly interactive?: boolean | undefined;
  readonly compact?: boolean | undefined;
  readonly isLoadingData?: boolean | undefined;
  readonly now?: Date | undefined;
  readonly range?: DashboardRange | undefined;
  readonly onRefresh?: (() => void) | undefined;
  readonly onRangeChange?: ((nextRange: DashboardRange) => void) | undefined;
  readonly onHideWidget?: (() => void) | undefined;
}

const DRAFT_LOADING_ROWS = [0, 1] as const;

export function DashboardDraftList({
  items,
  interactive = false,
  compact = false,
  isLoadingData = false,
  now,
  range,
  onRefresh,
  onRangeChange,
  onHideWidget,
}: DashboardDraftListProps) {
  return (
    <DashboardWidgetFrame interactive={interactive}>
      <div className={cn('flex h-full min-h-0 flex-col', compact ? 'gap-2.5 p-3' : 'gap-3 p-4')}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-foreground">Perlu Persetujuan</h2>
            <p className="truncate text-xs text-muted-foreground">
              Usulan terbaru yang menunggu keputusan Anda.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Link
              to="/approvals?status=pending_review"
              className="dashboard-no-drag hidden min-h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-primary transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            >
              Lihat semua
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Link>
            <DashboardWidgetMenu
              label="Perlu Persetujuan"
              range={range}
              onRefresh={onRefresh}
              onRangeChange={onRangeChange}
              onHideWidget={onHideWidget}
              alwaysVisible={compact}
            />
          </div>
        </div>

        <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
          {isLoadingData ? (
            <div className="flex flex-col gap-2" aria-busy="true" aria-label="Memuat usulan menunggu persetujuan">
              {DRAFT_LOADING_ROWS.map((row) => (
                <div
                  key={row}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-border bg-background/50 p-3"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Skeleton className="h-4 w-3/5 rounded-sm motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-2/5 rounded-sm motion-reduce:animate-none" />
                  </div>
                  <Skeleton className="h-3.5 w-20 shrink-0 rounded-sm motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 py-6 text-center">
              <CheckCircle2Icon className="size-5 text-muted-foreground" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <p className="text-sm font-medium text-foreground">Semua usulan sudah ditinjau</p>
                <p className="text-xs text-muted-foreground">
                  Usulan baru dari Chat AI akan muncul di sini sebelum dijalankan.
                </p>
              </div>
              <Button asChild variant="outline" size="sm" className="dashboard-no-drag mt-1 min-h-11 cursor-pointer sm:min-h-8">
                <Link to="/chat">Buka Chat AI</Link>
              </Button>
            </div>
          ) : (
            items.map((item) => (
              <Link
                key={item.id}
                to={`/approvals?draft=${encodeURIComponent(item.id)}`}
                className="dashboard-no-drag flex min-h-14 cursor-pointer flex-col gap-1.5 rounded-lg border border-border bg-background/50 p-3 transition-colors outline-none hover:border-primary/35 hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-foreground">
                      {item.title}
                    </span>
                    <StatusBadge status={mapApprovalToSemanticStatus(item.status)} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {resolveCanonicalActionLabel(item.action_type)} ·{' '}
                    {formatRelativeTimeId(item.created_at, now)}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-foreground tabular-nums">
                  {item.total_amount !== null ? formatRupiahId(item.total_amount) : 'Non-nominal'}
                </span>
              </Link>
            ))
          )}
        </div>
      </div>
    </DashboardWidgetFrame>
  );
}
