import 'react-grid-layout/css/styles.css';
import '@/features/dashboard/styles/dashboard-grid.css';
import { useCallback, useMemo, type ReactNode } from 'react';
import {
  ResponsiveGridLayout,
  useContainerWidth,
  type Layout,
  type ResponsiveLayouts,
} from 'react-grid-layout';
import { DashboardActivityFeed } from '@/features/dashboard/components/dashboard-activity-feed';
import { DashboardDraftList } from '@/features/dashboard/components/dashboard-draft-list';
import { DashboardKpiCard } from '@/features/dashboard/components/dashboard-kpi-card';
import { DashboardQuickActions } from '@/features/dashboard/components/dashboard-quick-actions';
import type {
  DashboardKpiMetricKey,
  DashboardLayoutState,
  DashboardRange,
  DashboardSnapshot,
  DashboardWidgetId,
} from '@/features/dashboard/types/schema';
import {
  areLayoutsEqual,
  getWidgetConstraints,
  mergeVisibleUpdates,
  waterflowCompactor,
} from '@/features/dashboard/utils/dashboard-layout';

export interface DashboardGridProps {
  readonly snapshot: DashboardSnapshot;
  readonly layout: DashboardLayoutState;
  readonly range: DashboardRange;
  readonly isStaleRange?: boolean | undefined;
  readonly onCommitLayout: (nextLayout: DashboardLayoutState) => void;
  readonly onHideWidget: (widgetId: DashboardWidgetId) => void;
  readonly onRefresh: () => void;
  readonly onRangeChange: (nextRange: DashboardRange) => void;
  readonly onOpenDetail: (metricKey: DashboardKpiMetricKey) => void;
}

const GRID_BREAKPOINTS = { lg: 900, md: 0 } as const;
const GRID_COLS = { lg: 4, md: 2 } as const;
const GRID_ROW_HEIGHT = 126;

export function DashboardGrid({
  snapshot,
  layout,
  range,
  isStaleRange = false,
  onCommitLayout,
  onHideWidget,
  onRefresh,
  onRangeChange,
  onOpenDetail,
}: DashboardGridProps) {
  const { width, mounted, containerRef } = useContainerWidth({
    measureBeforeMount: true,
    debounceTimeout: 80,
  });

  const activeBreakpoint: 'lg' | 'md' = width > GRID_BREAKPOINTS.lg ? 'lg' : 'md';
  const hiddenSet = useMemo(() => new Set<DashboardWidgetId>(layout.hidden), [layout.hidden]);

  const responsiveLayouts = useMemo<ResponsiveLayouts<'lg' | 'md'>>(() => {
    const mapItems = (
      items: DashboardLayoutState['lg'],
      breakpoint: 'lg' | 'md',
    ) =>
      items
        .filter((item) => !hiddenSet.has(item.i))
        .map((item) => {
          const constraints = getWidgetConstraints(item.i, breakpoint);
          return {
            i: item.i,
            x: item.x,
            y: item.y,
            w: item.w,
            h: item.h,
            minW: constraints.minW,
            maxW: constraints.maxW,
            minH: constraints.minH,
            maxH: constraints.maxH,
            isResizable: constraints.isResizable,
          };
        });

    return {
      lg: mapItems(layout.lg, 'lg'),
      md: mapItems(layout.md, 'md'),
    };
  }, [hiddenSet, layout.lg, layout.md]);

  const visibleIds = useMemo(
    () => layout.lg.filter((item) => !hiddenSet.has(item.i)).map((item) => item.i),
    [hiddenSet, layout.lg],
  );

  const handleInteractionStop = useCallback(
    (nextLayout: Layout) => {
      const merged = mergeVisibleUpdates(layout, activeBreakpoint, nextLayout);
      if (!areLayoutsEqual(layout, merged)) {
        onCommitLayout(merged);
      }
    },
    [activeBreakpoint, layout, onCommitLayout],
  );

  const renderWidget = (id: DashboardWidgetId): ReactNode => {
    switch (id) {
      case 'kpi-pending':
        return (
          <DashboardKpiCard
            widgetId={id}
            title="Menunggu Persetujuan"
            metric={snapshot.metrics.pending}
            valueMode="total"
            tone="terracotta"
            range={range}
            interactive
            isLoadingData={isStaleRange}
            onOpenDetail={() => onOpenDetail('pending')}
            onRefresh={onRefresh}
            onRangeChange={onRangeChange}
            onHideWidget={() => onHideWidget(id)}
          />
        );
      case 'kpi-executed':
        return (
          <DashboardKpiCard
            widgetId={id}
            title="Aksi Selesai"
            metric={snapshot.metrics.executed}
            valueMode="current"
            tone="primary"
            range={range}
            interactive
            isLoadingData={isStaleRange}
            onOpenDetail={() => onOpenDetail('executed')}
            onRefresh={onRefresh}
            onRangeChange={onRangeChange}
            onHideWidget={() => onHideWidget(id)}
          />
        );
      case 'kpi-files':
        return (
          <DashboardKpiCard
            widgetId={id}
            title="Berkas Tersimpan"
            metric={snapshot.metrics.files}
            valueMode="current"
            tone="primary"
            range={range}
            interactive
            isLoadingData={isStaleRange}
            onOpenDetail={() => onOpenDetail('files')}
            onRefresh={onRefresh}
            onRangeChange={onRangeChange}
            onHideWidget={() => onHideWidget(id)}
          />
        );
      case 'kpi-chats':
        return (
          <DashboardKpiCard
            widgetId={id}
            title="Percakapan AI"
            metric={snapshot.metrics.chats}
            valueMode="current"
            tone="primary"
            range={range}
            interactive
            isLoadingData={isStaleRange}
            onOpenDetail={() => onOpenDetail('chats')}
            onRefresh={onRefresh}
            onRangeChange={onRangeChange}
            onHideWidget={() => onHideWidget(id)}
          />
        );
      case 'quick-actions':
        return (
          <DashboardQuickActions
            interactive
            range={range}
            onRefresh={onRefresh}
            onRangeChange={onRangeChange}
            onHideWidget={() => onHideWidget(id)}
          />
        );
      case 'pending-drafts':
        return (
          <DashboardDraftList
            items={snapshot.pending_drafts}
            interactive
            isLoadingData={isStaleRange}
            range={range}
            onRefresh={onRefresh}
            onRangeChange={onRangeChange}
            onHideWidget={() => onHideWidget(id)}
          />
        );
      case 'recent-activity':
        return (
          <DashboardActivityFeed
            items={snapshot.recent_activities}
            interactive
            isLoadingData={isStaleRange}
            range={range}
            onRefresh={onRefresh}
            onRangeChange={onRangeChange}
            onHideWidget={() => onHideWidget(id)}
          />
        );
    }
  };

  return (
    <div ref={containerRef} className="hidden min-w-0 flex-col gap-4 md:flex">
      {mounted && width > 0 && visibleIds.length > 0 ? (
        <ResponsiveGridLayout
          className="dashboard-rgl"
          width={width}
          breakpoint={activeBreakpoint}
          layouts={responsiveLayouts}
          breakpoints={GRID_BREAKPOINTS}
          cols={GRID_COLS}
          rowHeight={GRID_ROW_HEIGHT}
          margin={[14, 14]}
          containerPadding={[0, 0]}
          compactor={waterflowCompactor}
          dragConfig={{
            enabled: true,
            bounded: true,
            threshold: 4,
            cancel: '.dashboard-no-drag',
          }}
          resizeConfig={{
            enabled: true,
            handles: ['se'],
          }}
          onDragStop={handleInteractionStop}
          onResizeStop={handleInteractionStop}
        >
          {visibleIds.map((id) => (
            <div key={id} className="h-full min-h-0 min-w-0">
              {renderWidget(id)}
            </div>
          ))}
        </ResponsiveGridLayout>
      ) : null}
    </div>
  );
}
