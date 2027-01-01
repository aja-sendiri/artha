import type {
  BugReportResource,
  BugReportStatus,
} from '@/features/bug-report/types/schema';

export type BugReportStatusFilter = BugReportStatus | 'all';

export const BUG_REPORT_STATUS_FILTER_OPTIONS: ReadonlyArray<{
  readonly value: BugReportStatusFilter;
  readonly label: string;
}> = [
  { value: 'all', label: 'Semua status' },
  { value: 'queued', label: 'Menunggu diproses' },
  { value: 'syncing', label: 'Sedang diproses' },
  { value: 'synced', label: 'Terkirim ke GitHub' },
  { value: 'failed', label: 'Perlu ditinjau' },
];

export function filterBugReports(
  items: readonly BugReportResource[],
  searchQuery: string,
  statusFilter: BugReportStatusFilter,
): BugReportResource[] {
  const keyword = searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) {
      return false;
    }
    if (keyword === '') {
      return true;
    }
    return `${item.code} ${item.title} ${item.description}`.toLowerCase().includes(keyword);
  });
}
