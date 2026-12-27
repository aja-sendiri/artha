import { useCallback, useMemo, useState } from 'react';
import { PageHeader } from '@/components/custom/page-header';
import { DashboardGrid } from '@/features/dashboard/components/dashboard-grid';
import {
  DashboardMetricDetailDialog,
  type DashboardMetricDetailDescriptor,
} from '@/features/dashboard/components/dashboard-metric-detail-dialog';
import { DashboardMobileView } from '@/features/dashboard/components/dashboard-mobile-view';
import {
  DashboardErrorAlert,
  DashboardLoadingSkeleton,
} from '@/features/dashboard/components/dashboard-states';
import { DashboardToolbar } from '@/features/dashboard/components/dashboard-toolbar';
import { useDashboard } from '@/features/dashboard/hooks/useDashboard';
import { useDashboardRangeUrl } from '@/features/dashboard/hooks/useDashboardRangeUrl';
import type {
  DashboardKpiMetricKey,
  DashboardWidgetId,
} from '@/features/dashboard/types/schema';
import { useWorkspace } from '@/features/workspaces';

export interface DashboardPageProps {
  readonly approvalsPendingCount?: number | undefined;
}

export function DashboardPage({ approvalsPendingCount }: DashboardPageProps = {}) {
  const { activeWorkspaceId } = useWorkspace();
  const { range, setRange } = useDashboardRangeUrl();
  const {
    snapshot,
    layout,
    showSkeleton,
    isRefreshing,
    isStaleRange,
    errorMessage,
    refresh,
    commitLayout,
    setWidgetVisible,
  } = useDashboard({
    workspaceId: activeWorkspaceId,
    range,
    approvalsPendingCount,
  });

  const [manageOpen, setManageOpen] = useState(false);
  const [detailKey, setDetailKey] = useState<DashboardKpiMetricKey | null>(null);
  const showDataSkeleton = isStaleRange || isRefreshing;

  const handleHideWidget = useCallback(
    (widgetId: DashboardWidgetId) => {
      setWidgetVisible(widgetId, false);
    },
    [setWidgetVisible],
  );

  const activeDetail = useMemo<DashboardMetricDetailDescriptor | null>(() => {
    if (snapshot === null || detailKey === null) {
      return null;
    }
    switch (detailKey) {
      case 'pending':
        return {
          title: 'Menunggu Persetujuan',
          description: 'Tren usulan aksi yang menunggu keputusan Anda.',
          breakdownTitle: 'Rincian menurut jenis aksi',
          metric: snapshot.metrics.pending,
          valueMode: 'total',
          tone: 'terracotta',
          href: '/approvals?status=pending_review',
          actionLabel: 'Buka Persetujuan',
        };
      case 'executed':
        return {
          title: 'Aksi Selesai',
          description: 'Tren usulan aksi yang berhasil dieksekusi.',
          breakdownTitle: 'Rincian menurut jenis aksi',
          metric: snapshot.metrics.executed,
          valueMode: 'current',
          tone: 'primary',
          href: '/approvals?status=executed',
          actionLabel: 'Lihat Riwayat Aksi',
        };
      case 'files':
        return {
          title: 'Berkas Tersimpan',
          description: 'Tren dokumen baru yang masuk ke pustaka berkas.',
          breakdownTitle: 'Rincian menurut jenis berkas',
          metric: snapshot.metrics.files,
          valueMode: 'current',
          tone: 'primary',
          href: '/files',
          actionLabel: 'Buka Files',
        };
      case 'chats':
        return {
          title: 'Percakapan AI',
          description: 'Tren sesi percakapan baru pada workspace aktif.',
          breakdownTitle: 'Percakapan terbaru pada rentang ini',
          metric: snapshot.metrics.chats,
          valueMode: 'current',
          tone: 'primary',
          href: '/chat',
          actionLabel: 'Buka Chat AI',
        };
    }
  }, [detailKey, snapshot]);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Dashboard"
        description="Ringkasan operasional workspace yang dapat diatur ulang langsung."
      />

      <DashboardToolbar
        range={range}
        hiddenIds={layout.hidden}
        isRefreshing={isRefreshing}
        isDisabled={activeWorkspaceId === null || showSkeleton}
        manageOpen={manageOpen}
        onManageOpenChange={setManageOpen}
        onRangeChange={setRange}
        onToggleWidget={setWidgetVisible}
        onRefresh={refresh}
      />

      {errorMessage !== null && !showSkeleton ? (
        <DashboardErrorAlert message={errorMessage} onRetry={refresh} />
      ) : null}

      {showSkeleton ? (
        <DashboardLoadingSkeleton />
      ) : snapshot !== null ? (
        <>
          <DashboardMobileView
            snapshot={snapshot}
            range={range}
            isStaleRange={showDataSkeleton}
            onRangeChange={setRange}
            onRefresh={refresh}
            onOpenDetail={setDetailKey}
          />
          <DashboardGrid
            snapshot={snapshot}
            layout={layout}
            range={range}
            isStaleRange={showDataSkeleton}
            onCommitLayout={commitLayout}
            onHideWidget={handleHideWidget}
            onRefresh={refresh}
            onRangeChange={setRange}
            onOpenDetail={setDetailKey}
          />
        </>
      ) : null}

      <DashboardMetricDetailDialog
        detail={activeDetail}
        range={snapshot?.range ?? range}
        isLoadingData={showDataSkeleton}
        onOpenChange={(open) => {
          if (!open) {
            setDetailKey(null);
          }
        }}
      />
    </div>
  );
}
