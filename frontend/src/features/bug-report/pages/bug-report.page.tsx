import { useCallback, useMemo, useRef, useState } from 'react';
import { RefreshCwIcon } from 'lucide-react';
import { PageHeader } from '@/components/custom/page-header';
import { Button } from '@/components/ui/button';
import { BugReportForm } from '@/features/bug-report/components/bug-report-form';
import { BugReportListFilter } from '@/features/bug-report/components/bug-report-list-filter';
import {
  filterBugReports,
  type BugReportStatusFilter,
} from '@/features/bug-report/utils/bug-report-filters';
import {
  BugReportList,
  BugReportsEmptyState,
  BugReportsErrorAlert,
  BugReportsLoadingSkeleton,
} from '@/features/bug-report/components/bug-reports-list-states';
import { useBugReports } from '@/features/bug-report/hooks/useBugReports';
import { useWorkspace } from '@/features/workspaces';

export function BugReportPage() {
  const { activeWorkspaceId } = useWorkspace();
  const {
    items,
    showSkeleton,
    isRefreshing,
    loadError,
    retryLoad,
    submitReport,
    retryReport,
    openScreenshot,
  } = useBugReports(activeWorkspaceId);
  const formCardRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<BugReportStatusFilter>('all');

  const filteredItems = useMemo(
    () => filterBugReports(items, searchQuery, statusFilter),
    [items, searchQuery, statusFilter],
  );
  const hasActiveFilter = statusFilter !== 'all' || searchQuery.trim() !== '';

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setStatusFilter('all');
  }, []);

  const focusForm = useCallback(() => {
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.getElementById('bug-report-title')?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Laporkan Bug"
        description="Tulis kendala yang Anda alami di Artha. Laporan dikirim ke tim developer melalui GitHub tanpa perlu akun GitHub."
        trailing={
          <Button
            type="button"
            variant="outline"
            onClick={retryLoad}
            disabled={activeWorkspaceId === null || isRefreshing}
            className="min-h-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-9"
          >
            <RefreshCwIcon
              className={isRefreshing ? 'size-4 animate-spin motion-reduce:animate-none' : 'size-4'}
              aria-hidden="true"
            />
            Muat ulang
          </Button>
        }
      />

      <div ref={formCardRef}>
        <BugReportForm
          activeWorkspaceId={activeWorkspaceId}
          isRefreshing={isRefreshing}
          onSubmit={submitReport}
        />
      </div>

      <section aria-labelledby="bug-report-history-heading" className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="flex flex-col gap-1">
            <h2
              id="bug-report-history-heading"
              className="font-heading text-base font-semibold text-foreground"
            >
              Laporan saya
            </h2>
            <p className="text-sm text-muted-foreground">
              Riwayat laporan bug yang Anda kirim di workspace ini beserta status pengirimannya.
            </p>
          </div>
        </div>

        {loadError !== null && !showSkeleton ? (
          <BugReportsErrorAlert
            message={loadError}
            onRetry={activeWorkspaceId !== null ? retryLoad : undefined}
          />
        ) : null}

        {!showSkeleton && loadError === null && items.length > 0 ? (
          <BugReportListFilter
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            onResetFilters={resetFilters}
          />
        ) : null}

        {showSkeleton ? (
          <BugReportsLoadingSkeleton />
        ) : loadError === null && items.length === 0 ? (
          <BugReportsEmptyState onStartReport={focusForm} />
        ) : loadError === null && filteredItems.length === 0 && hasActiveFilter ? (
          <BugReportsEmptyState filtered onResetFilters={resetFilters} />
        ) : filteredItems.length > 0 ? (
          <BugReportList
            items={filteredItems}
            onRetry={retryReport}
            onOpenScreenshot={openScreenshot}
          />
        ) : null}
      </section>
    </div>
  );
}
