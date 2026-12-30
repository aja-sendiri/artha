import { useCallback, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DashboardSparkline,
  type DashboardChartTone,
} from '@/features/dashboard/components/dashboard-sparkline';
import { DashboardWidgetFrame } from '@/features/dashboard/components/dashboard-widget-frame';
import { DashboardWidgetMenu } from '@/features/dashboard/components/dashboard-widget-menu';
import type {
  DashboardMetricSeries,
  DashboardRange,
  DashboardWidgetId,
} from '@/features/dashboard/types/schema';
import { formatMetricDelta } from '@/features/dashboard/utils/dashboard-formatters';
import { cn } from '@/lib/utils';

const CLICK_DRAG_THRESHOLD_PX = 5;

export interface DashboardKpiCardProps {
  readonly widgetId: DashboardWidgetId;
  readonly title: string;
  readonly metric: DashboardMetricSeries;
  readonly valueMode: 'total' | 'current';
  readonly tone?: DashboardChartTone | undefined;
  readonly range?: DashboardRange | undefined;
  readonly interactive?: boolean | undefined;
  readonly compact?: boolean | undefined;
  readonly isLoadingData?: boolean | undefined;
  readonly onOpenDetail: () => void;
  readonly onRefresh?: (() => void) | undefined;
  readonly onRangeChange?: ((nextRange: DashboardRange) => void) | undefined;
  readonly onHideWidget?: (() => void) | undefined;
}

export function DashboardKpiCard({
  title,
  metric,
  valueMode,
  tone = 'primary',
  range,
  interactive = false,
  compact = false,
  isLoadingData = false,
  onOpenDetail,
  onRefresh,
  onRangeChange,
  onHideWidget,
}: DashboardKpiCardProps) {
  const headlineValue = valueMode === 'total' ? metric.total : metric.current;
  const delta = formatMetricDelta(metric.current, metric.previous);
  const pointerOriginRef = useRef<{ readonly x: number; readonly y: number } | null>(null);

  const handlePointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    pointerOriginRef.current = { x: event.clientX, y: event.clientY };
  }, []);

  const handleCardClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const origin = pointerOriginRef.current;
      pointerOriginRef.current = null;
      if (origin !== null) {
        const dx = Math.abs(event.clientX - origin.x);
        const dy = Math.abs(event.clientY - origin.y);
        if (dx > CLICK_DRAG_THRESHOLD_PX || dy > CLICK_DRAG_THRESHOLD_PX) {
          return;
        }
      }
      onOpenDetail();
    },
    [onOpenDetail],
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) {
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onOpenDetail();
      }
    },
    [onOpenDetail],
  );

  return (
    <DashboardWidgetFrame interactive={interactive} className={compact ? 'min-h-36' : undefined}>
      <div
        role="button"
        tabIndex={0}
        aria-label={`Lihat detail ${title}`}
        onPointerDown={handlePointerDown}
        onClick={handleCardClick}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex h-full min-h-0 flex-col outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          compact ? 'cursor-pointer gap-2 p-3' : 'gap-2.5 p-4',
          !compact && !interactive && 'cursor-pointer',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-xs font-medium text-muted-foreground">
              {title}
            </span>
            {isLoadingData ? (
              <div className="flex items-center gap-2 py-0.5" aria-busy="true" aria-label={`Memuat data ${title}`}>
                <Skeleton className={cn('rounded-md motion-reduce:animate-none', compact ? 'h-6 w-12' : 'h-7 w-16')} />
                <Skeleton className="h-3.5 w-10 rounded-md motion-reduce:animate-none" />
              </div>
            ) : (
              <div className="flex flex-wrap items-baseline gap-2">
                <span
                  className={cn(
                    'font-heading font-semibold tracking-tight text-foreground tabular-nums',
                    compact ? 'text-xl' : 'text-2xl',
                  )}
                >
                  {new Intl.NumberFormat('id-ID').format(headlineValue)}
                </span>
                {delta !== null ? (
                  <span
                    title="Perbandingan dengan periode sebelumnya dengan durasi yang sama"
                    className={cn(
                      'text-[11px] font-medium tabular-nums',
                      delta.tone === 'positive'
                        ? tone === 'terracotta'
                          ? 'text-terracotta-soft-foreground'
                          : 'text-primary'
                        : 'text-muted-foreground',
                    )}
                  >
                    {delta.text}
                  </span>
                ) : null}
              </div>
            )}
          </div>

          <DashboardWidgetMenu
            label={title}
            range={range}
            onRangeChange={onRangeChange}
            onOpenDetail={onOpenDetail}
            onRefresh={onRefresh}
            onHideWidget={onHideWidget}
            alwaysVisible={compact}
          />
        </div>

        <div className={cn('min-h-0 flex-1', compact ? 'h-16 flex-none' : 'min-h-18')}>
          {isLoadingData ? (
            <Skeleton className="h-full w-full rounded-lg motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <DashboardSparkline data={metric.series} metricLabel={title} tone={tone} compact={compact} />
          )}
        </div>
      </div>
    </DashboardWidgetFrame>
  );
}
