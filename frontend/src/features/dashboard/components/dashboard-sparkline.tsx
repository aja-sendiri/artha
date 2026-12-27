import { useId, useMemo, useSyncExternalStore } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardSeriesPoint } from '@/features/dashboard/types/schema';
import { cn } from '@/lib/utils';

export type DashboardChartTone = 'primary' | 'terracotta';

export interface DashboardSparklineProps {
  readonly data: readonly DashboardSeriesPoint[];
  readonly metricLabel: string;
  readonly tone?: DashboardChartTone | undefined;
  readonly detailed?: boolean | undefined;
  readonly compact?: boolean | undefined;
  readonly className?: string | undefined;
}

function subscribeNoop(): () => void {
  return () => {};
}

function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
}

interface CustomTooltipProps {
  readonly active?: boolean | undefined;
  readonly payload?: ReadonlyArray<{
    readonly value?: unknown;
    readonly payload?: DashboardSeriesPoint | undefined;
  }> | undefined;
  readonly metricLabel: string;
}

function ChartTooltipContent({ active, payload, metricLabel }: CustomTooltipProps) {
  if (!active || payload === undefined || payload.length === 0) {
    return null;
  }
  const first = payload[0];
  const point = first?.payload;
  const value = typeof first?.value === 'number' ? first.value : 0;

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {point !== undefined ? (
        <p className="mb-1 text-[11px] font-medium text-muted-foreground tabular-nums">
          {point.label}
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground">{metricLabel}</span>
        <span className="font-semibold text-foreground tabular-nums">
          {new Intl.NumberFormat('id-ID').format(value)}
        </span>
      </div>
    </div>
  );
}

export function DashboardSparkline({
  data,
  metricLabel,
  tone = 'primary',
  detailed = false,
  compact = false,
  className,
}: DashboardSparklineProps) {
  const isClient = useIsClient();
  const gradientId = useId().replace(/:/g, '');
  const hasValues = useMemo(() => data.some((point) => point.value > 0), [data]);
  const strokeColor = tone === 'terracotta' ? 'var(--chart-2)' : 'var(--chart-1)';
  const chartData = useMemo(() => data.map((point) => ({ ...point })), [data]);

  return (
    <div
      className={cn(
        'relative w-full min-w-0 select-none [&_svg]:outline-none [&_.recharts-wrapper]:outline-none',
        detailed ? 'h-56 sm:h-64' : compact ? 'h-16' : 'h-full min-h-18',
        className,
      )}
    >
      {isClient ? (
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={chartData}
            margin={
              detailed
                ? { top: 8, right: 12, bottom: 0, left: -12 }
                : { top: 4, right: 2, bottom: 2, left: 2 }
            }
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity={hasValues ? 0.22 : 0.08} />
                <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeOpacity={detailed ? 0.8 : 0.45}
            />
            {detailed ? (
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                minTickGap={28}
                tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              />
            ) : null}
            <YAxis
              orientation={detailed ? 'left' : 'right'}
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              width={detailed ? 38 : 26}
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
              domain={[0, hasValues ? 'auto' : 1]}
              tickCount={detailed ? 5 : 3}
            />
            {hasValues ? (
              <Tooltip
                cursor={{
                  stroke: strokeColor,
                  strokeWidth: 1,
                  strokeDasharray: '3 3',
                  strokeOpacity: 0.55,
                }}
                content={<ChartTooltipContent metricLabel={metricLabel} />}
              />
            ) : null}
            <Area
              type="monotone"
              dataKey="value"
              stroke={strokeColor}
              strokeWidth={detailed ? 2 : 1.75}
              fill={`url(#${gradientId})`}
              isAnimationActive={false}
              activeDot={
                hasValues
                  ? {
                      r: detailed ? 4 : 3,
                      fill: strokeColor,
                      stroke: 'var(--card)',
                      strokeWidth: 2,
                    }
                  : false
              }
            />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <div className="h-full w-full rounded-md bg-muted/30" aria-hidden="true" />
      )}

      {!hasValues ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rounded-md border border-border bg-background/90 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            Belum ada data
          </span>
        </div>
      ) : null}
    </div>
  );
}
