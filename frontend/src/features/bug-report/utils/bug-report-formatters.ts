import type {
  BugReportCategory,
  BugReportResource,
  BugReportStatus,
} from '@/features/bug-report/types/schema';
import { BUG_CATEGORY_OPTIONS } from '@/features/bug-report/types/schema';
import { isSafeDownloadUrl } from '@/features/files/api/getContextDownloadUrl';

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

export function formatBugReportFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  const mb = bytes / (1024 * 1024);
  const formatted = mb % 1 === 0 ? mb.toFixed(0) : mb.toFixed(1);
  return `${formatted.replace('.', ',')} MB`;
}

interface ClipboardItemLike {
  readonly kind: string;
  readonly type: string;
  getAsFile: () => File | null;
}

interface ClipboardDataLike {
  readonly items?: ArrayLike<ClipboardItemLike> | null | undefined;
}

export function extractClipboardImageFile(
  clipboardData: ClipboardDataLike | null | undefined,
): File | null {
  const items = clipboardData?.items;
  if (items === undefined || items === null) {
    return null;
  }
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (
      item !== undefined &&
      item.kind === 'file' &&
      item.type.toLowerCase().startsWith('image/')
    ) {
      const file = item.getAsFile();
      if (file !== null) {
        return file;
      }
    }
  }
  return null;
}

export function getSafeBugReportIssueUrl(item: BugReportResource): string | null {
  const url = item.github_issue_url;
  if (url === null || !url.startsWith('https://github.com/')) {
    return null;
  }
  return url;
}

function isSafePreviewImageSrc(rawUrl: string | null, allowInsecureHttp: boolean): rawUrl is string {
  if (rawUrl === null) {
    return false;
  }
  if (isSafeDownloadUrl(rawUrl, allowInsecureHttp)) {
    return true;
  }
  try {
    return new URL(rawUrl).protocol === 'blob:';
  } catch {
    return false;
  }
}

export function resolveBugScreenshotPreviewUrls(params: {
  readonly src: string | null;
  readonly downloadUrl?: string | null | undefined;
  readonly allowInsecureHttp?: boolean;
}): {
  readonly safeSrc: string | null;
  readonly safeDownloadUrl: string | null;
} {
  const allowInsecureHttp = params.allowInsecureHttp ?? Boolean(import.meta.env?.DEV);
  return {
    safeSrc: isSafePreviewImageSrc(params.src, allowInsecureHttp) ? params.src : null,
    safeDownloadUrl:
      params.downloadUrl !== undefined &&
      params.downloadUrl !== null &&
      isSafeDownloadUrl(params.downloadUrl, allowInsecureHttp)
        ? params.downloadUrl
        : null,
  };
}
