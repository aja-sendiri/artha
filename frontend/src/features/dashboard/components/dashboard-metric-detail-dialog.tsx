import { ArrowUpRightIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DashboardSparkline,
  type DashboardChartTone,
} from '@/features/dashboard/components/dashboard-sparkline';
import type { DashboardMetricSeries, DashboardRange } from '@/features/dashboard/types/schema';
import {
  DASHBOARD_RANGE_LABELS,
  formatMetricDelta,
  isSafeInternalPath,
} from '@/features/dashboard/utils/dashboard-formatters';

export interface DashboardMetricDetailDescriptor {
  readonly title: string;
  readonly description: string;
  readonly breakdownTitle: string;
  readonly metric: DashboardMetricSeries;
  readonly valueMode: 'total' | 'current';
  readonly tone: DashboardChartTone;
  readonly href: string;
  readonly actionLabel: string;
}

export interface DashboardMetricDetailDialogProps {
  readonly detail: DashboardMetricDetailDescriptor | null;
  readonly range: DashboardRange;
  readonly isLoadingData?: boolean | undefined;
  readonly onOpenChange: (open: boolean) => void;
}

export function DashboardMetricDetailDialog({
  detail,
  range,
  isLoadingData = false,
  onOpenChange,
}: DashboardMetricDetailDialogProps) {
  const maxCount =
    detail !== null && detail.metric.breakdown.length > 0
      ? Math.max(...detail.metric.breakdown.map((entry) => entry.count), 1)
      : 1;

  const delta =
    detail !== null ? formatMetricDelta(detail.metric.current, detail.metric.previous) : null;

  return (
    <Dialog open={detail !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        {detail !== null ? (
          <>
            <DialogHeader>
              <DialogTitle>{detail.title}</DialogTitle>
              <DialogDescription>
                {detail.description} Rentang: {DASHBOARD_RANGE_LABELS[range]}.
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/30 p-3.5 sm:grid-cols-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {detail.valueMode === 'total' ? 'Total aktif saat ini' : 'Pada rentang ini'}
                  </span>
                  {isLoadingData ? (
                    <Skeleton className="mt-1 h-6 w-14 rounded-md motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <span className="font-heading text-xl font-semibold text-foreground tabular-nums">
                      {new Intl.NumberFormat('id-ID').format(
                        detail.valueMode === 'total' ? detail.metric.total : detail.metric.current,
                      )}
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Total keseluruhan
                  </span>
                  {isLoadingData ? (
                    <Skeleton className="mt-1 h-6 w-14 rounded-md motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <span className="font-heading text-xl font-semibold text-foreground tabular-nums">
                      {new Intl.NumberFormat('id-ID').format(detail.metric.total)}
                    </span>
                  )}
                </div>
                <div className="col-span-2 flex flex-col gap-0.5 sm:col-span-1">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Vs periode sebelumnya
                  </span>
                  {isLoadingData ? (
                    <Skeleton className="mt-1 h-6 w-16 rounded-md motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <span className="font-heading text-xl font-semibold text-foreground tabular-nums">
                      {delta !== null ? delta.text : 'Tetap'}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card p-3">
                {isLoadingData ? (
                  <Skeleton className="h-56 w-full rounded-lg sm:h-64 motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <DashboardSparkline
                    data={detail.metric.series}
                    metricLabel={detail.title}
                    tone={detail.tone}
                    detailed
                  />
                )}
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-foreground">
                  {detail.breakdownTitle}
                </h3>
                {detail.metric.breakdown.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                    Belum ada rincian aktivitas pada rentang {DASHBOARD_RANGE_LABELS[range]}.
                  </p>
                ) : (
                  <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                    {detail.metric.breakdown.map((entry) => {
                      const ratio = Math.round((entry.count / maxCount) * 100);
                      const targetHref = isSafeInternalPath(entry.href) ? entry.href : detail.href;
                      return (
                        <Link
                          key={entry.key}
                          to={targetHref}
                          onClick={() => onOpenChange(false)}
                          className="relative flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-xs transition-colors outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        >
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 left-0 bg-primary/10"
                            style={{ width: `${ratio}%` }}
                          />
                          <span className="relative z-10 min-w-0 truncate font-medium text-foreground">
                            {entry.label}
                          </span>
                          <span className="relative z-10 shrink-0 font-semibold text-foreground tabular-nums">
                            {new Intl.NumberFormat('id-ID').format(entry.count)}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="min-h-11 cursor-pointer sm:min-h-9"
              >
                Tutup
              </Button>
              <Button asChild className="min-h-11 cursor-pointer sm:min-h-9">
                <Link to={detail.href} onClick={() => onOpenChange(false)}>
                  {detail.actionLabel}
                  <ArrowUpRightIcon className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
