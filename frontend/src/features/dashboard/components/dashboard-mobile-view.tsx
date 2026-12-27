import { DashboardActivityFeed } from '@/features/dashboard/components/dashboard-activity-feed';
import { DashboardDraftList } from '@/features/dashboard/components/dashboard-draft-list';
import { DashboardKpiCard } from '@/features/dashboard/components/dashboard-kpi-card';
import { DashboardQuickActions } from '@/features/dashboard/components/dashboard-quick-actions';
import {
  DASHBOARD_RANGES,
  type DashboardKpiMetricKey,
  type DashboardRange,
  type DashboardSnapshot,
} from '@/features/dashboard/types/schema';
import { DASHBOARD_RANGE_SHORT_LABELS } from '@/features/dashboard/utils/dashboard-formatters';
import { cn } from '@/lib/utils';

export interface DashboardMobileViewProps {
  readonly snapshot: DashboardSnapshot;
  readonly range: DashboardRange;
  readonly isStaleRange?: boolean | undefined;
  readonly onRangeChange: (nextRange: DashboardRange) => void;
  readonly onRefresh: () => void;
  readonly onOpenDetail: (metricKey: DashboardKpiMetricKey) => void;
}

export function DashboardMobileView({
  snapshot,
  range,
  isStaleRange = false,
  onRangeChange,
  onRefresh,
  onOpenDetail,
}: DashboardMobileViewProps) {
  return (
    <div className="flex min-w-0 flex-col gap-4 md:hidden">
      <div
        role="group"
        aria-label="Rentang waktu dashboard"
        className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-muted/40 p-1"
      >
        {DASHBOARD_RANGES.map((option) => {
          const isActive = option === range;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={isActive}
              onClick={() => onRangeChange(option)}
              className={cn(
                'min-h-11 cursor-pointer rounded-lg px-2 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {DASHBOARD_RANGE_SHORT_LABELS[option]}
            </button>
          );
        })}
      </div>

      <section aria-label="Metrik utama" className="grid grid-cols-2 gap-3">
        <DashboardKpiCard
          widgetId="kpi-pending"
          title="Menunggu Persetujuan"
          metric={snapshot.metrics.pending}
          valueMode="total"
          tone="terracotta"
          range={range}
          compact
          isLoadingData={isStaleRange}
          onOpenDetail={() => onOpenDetail('pending')}
          onRefresh={onRefresh}
          onRangeChange={onRangeChange}
        />
        <DashboardKpiCard
          widgetId="kpi-executed"
          title="Aksi Selesai"
          metric={snapshot.metrics.executed}
          valueMode="current"
          tone="primary"
          range={range}
          compact
          isLoadingData={isStaleRange}
          onOpenDetail={() => onOpenDetail('executed')}
          onRefresh={onRefresh}
          onRangeChange={onRangeChange}
        />
        <DashboardKpiCard
          widgetId="kpi-files"
          title="Berkas Tersimpan"
          metric={snapshot.metrics.files}
          valueMode="current"
          tone="primary"
          range={range}
          compact
          isLoadingData={isStaleRange}
          onOpenDetail={() => onOpenDetail('files')}
          onRefresh={onRefresh}
          onRangeChange={onRangeChange}
        />
        <DashboardKpiCard
          widgetId="kpi-chats"
          title="Percakapan AI"
          metric={snapshot.metrics.chats}
          valueMode="current"
          tone="primary"
          range={range}
          compact
          isLoadingData={isStaleRange}
          onOpenDetail={() => onOpenDetail('chats')}
          onRefresh={onRefresh}
          onRangeChange={onRangeChange}
        />
      </section>

      <DashboardQuickActions compact />
      <DashboardDraftList items={snapshot.pending_drafts} compact isLoadingData={isStaleRange} />
      <DashboardActivityFeed items={snapshot.recent_activities} compact isLoadingData={isStaleRange} />
    </div>
  );
}
