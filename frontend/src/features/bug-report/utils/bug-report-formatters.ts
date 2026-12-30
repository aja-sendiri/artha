import type {
  BugReportCategory,
  BugReportResource,
  BugReportStatus,
} from '@/features/bug-report/types/schema';
import { BUG_CATEGORY_OPTIONS } from '@/features/bug-report/types/schema';

export type BugReportBadgeVariant = 'secondary' | 'warning' | 'default' | 'destructive';

export interface BugReportStatusMeta {
  readonly label: string;
  readonly variant: BugReportBadgeVariant;
}

const STATUS_META: Record<BugReportStatus, BugReportStatusMeta> = {
  queued: { label: 'Menunggu diproses', variant: 'warning' },
  syncing: { label: 'Sedang diproses', variant: 'warning' },
  synced: { label: 'Terkirim ke GitHub', variant: 'default' },
  failed: { label: 'Perlu ditinjau', variant: 'destructive' },
};

export function getBugReportStatusMeta(status: BugReportStatus): BugReportStatusMeta {
  return STATUS_META[status];
}

export function isBugReportInProgress(status: BugReportStatus): boolean {
  return status === 'queued' || status === 'syncing';
}

export function getBugReportCategoryLabel(category: BugReportCategory): string {
  return BUG_CATEGORY_OPTIONS.find((option) => option.value === category)?.label ?? 'Lainnya';
}

export function formatBugReportDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getSafeBugReportIssueUrl(item: BugReportResource): string | null {
  const url = item.github_issue_url;
  if (url === null || !url.startsWith('https://github.com/')) {
    return null;
  }
  return url;
}
