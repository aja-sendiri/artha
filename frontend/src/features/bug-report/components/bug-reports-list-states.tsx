import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircleIcon,
  BugIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  ImageIcon,
  Loader2Icon,
  RefreshCwIcon,
  RotateCcwIcon,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { BugScreenshotPreviewDialog } from '@/features/bug-report/components/bug-screenshot-preview-dialog';
import type { BugReportResource } from '@/features/bug-report/types/schema';
import {
  formatBugReportDate,
  getBugReportCategoryLabel,
  getBugReportStatusMeta,
  getSafeBugReportIssueUrl,
} from '@/features/bug-report/utils/bug-report-formatters';

const DESCRIPTION_COLLAPSED_CLASS = 'line-clamp-3';
const DESCRIPTION_EXPANDED_CLASS = 'whitespace-pre-wrap break-words';

export function BugReportsLoadingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat daftar laporan bug" className="flex flex-col gap-3">
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
        >
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-2/5 rounded-sm motion-reduce:animate-none" />
            <Skeleton className="h-5 w-20 rounded-full motion-reduce:animate-none" />
          </div>
          <Skeleton className="h-3 w-full rounded-sm motion-reduce:animate-none" />
          <Skeleton className="h-3 w-3/4 rounded-sm motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}

export interface BugReportsEmptyStateProps {
  readonly onStartReport?: () => void;
  readonly filtered?: boolean;
  readonly onResetFilters?: (() => void) | undefined;
}

export function BugReportsEmptyState({
  onStartReport,
  filtered = false,
  onResetFilters,
}: BugReportsEmptyStateProps) {
  return (
    <Empty className="rounded-xl border border-dashed border-border bg-card py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BugIcon className="size-5" aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>
          {filtered ? 'Tidak ada laporan yang cocok' : 'Belum ada laporan bug'}
        </EmptyTitle>
        <EmptyDescription>
          {filtered
            ? 'Coba ubah kata kunci pencarian atau filter status untuk melihat laporan lainnya.'
            : 'Laporan yang Anda kirim melalui formulir di atas akan tampil di sini beserta status dan tautan issue GitHub-nya.'}
        </EmptyDescription>
      </EmptyHeader>
      {filtered && onResetFilters !== undefined ? (
        <EmptyContent>
          <Button
            type="button"
            variant="outline"
            onClick={onResetFilters}
            className="min-h-11 cursor-pointer sm:min-h-9"
          >
            Reset pencarian
          </Button>
        </EmptyContent>
      ) : null}
      {!filtered && onStartReport !== undefined ? (
        <EmptyContent>
          <Button
            type="button"
            variant="outline"
            onClick={onStartReport}
            className="min-h-11 cursor-pointer sm:min-h-9"
          >
            Tulis laporan pertama
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}

export interface BugReportsErrorAlertProps {
  readonly message: string;
  readonly onRetry?: (() => void) | undefined;
}

export function BugReportsErrorAlert({ message, onRetry }: BugReportsErrorAlertProps) {
  return (
    <Alert
      variant="destructive"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-destructive-border bg-destructive-soft px-4 py-3 text-destructive-soft-foreground *:data-[slot=alert-description]:text-destructive-soft-foreground"
    >
      <AlertDescription className="flex items-center gap-2 text-destructive-soft-foreground">
        <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </AlertDescription>
      {onRetry !== undefined ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRetry}
          className="min-h-11 cursor-pointer sm:min-h-9"
        >
          <RefreshCwIcon className="size-3.5" aria-hidden="true" />
          Coba lagi
        </Button>
      ) : null}
    </Alert>
  );
}

function BugReportDescription({ description }: { readonly description: string }) {
  const [expanded, setExpanded] = useState(false);
  const descriptionId = useId();
  const shouldCollapse = description.length > 220 || description.split('\n').length > 3;
  if (!shouldCollapse) {
    return (
      <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{description}</p>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <p
        id={descriptionId}
        className={`text-sm text-muted-foreground ${expanded ? DESCRIPTION_EXPANDED_CLASS : DESCRIPTION_COLLAPSED_CLASS}`}
      >
        {description}
      </p>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={descriptionId}
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none sm:min-h-0"
      >
        {expanded ? 'Tampilkan lebih sedikit' : 'Selengkapnya'}
        <ChevronDownIcon
          className={`size-3.5 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

export interface BugReportListProps {
  readonly items: readonly BugReportResource[];
  readonly onRetry?: ((id: string) => Promise<{ readonly ok: boolean; readonly error: string | null }>) | undefined;
  readonly onOpenScreenshot?: ((id: string) => Promise<{
    readonly ok: boolean;
    readonly error: string | null;
    readonly url?: string | undefined;
  }>) | undefined;
}

export function BugReportList({ items, onRetry, onOpenScreenshot }: BugReportListProps) {
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryErrorId, setRetryErrorId] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [openingScreenshotId, setOpeningScreenshotId] = useState<string | null>(null);
  const [screenshotErrorId, setScreenshotErrorId] = useState<string | null>(null);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);
  const [previewScreenshot, setPreviewScreenshot] = useState<{
    readonly url: string;
    readonly fileName: string;
    readonly fileSizeBytes: number;
  } | null>(null);
  const retryingRef = useRef<string | null>(null);
  const openingScreenshotRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function handleOpenScreenshot(report: BugReportResource): Promise<void> {
    if (
      openingScreenshotRef.current !== null ||
      onOpenScreenshot === undefined ||
      report.screenshot === null
    ) {
      return;
    }
    openingScreenshotRef.current = report.id;
    setOpeningScreenshotId(report.id);
    setScreenshotErrorId(null);
    setScreenshotError(null);
    const result = await onOpenScreenshot(report.id);
    openingScreenshotRef.current = null;
    if (!mountedRef.current) {
      return;
    }
    setOpeningScreenshotId(null);
    if (result.ok && result.url !== undefined) {
      setPreviewScreenshot({
        url: result.url,
        fileName: report.screenshot.file_name,
        fileSizeBytes: report.screenshot.file_size,
      });
      return;
    }
    setScreenshotErrorId(report.id);
    setScreenshotError(result.error ?? 'Gagal membuka lampiran screenshot.');
  }
  const activeRetryingId =
    retryingId !== null && items.some((item) => item.id === retryingId && item.status === 'failed')
      ? retryingId
      : null;

  async function handleRetry(id: string): Promise<void> {
    if (retryingRef.current !== null || onRetry === undefined) {
      return;
    }
    retryingRef.current = id;
    setRetryingId(id);
    setRetryErrorId(null);
    setRetryError(null);
    const result = await onRetry(id);
    retryingRef.current = null;
    if (!mountedRef.current) {
      return;
    }
    setRetryingId(null);
    if (!result.ok) {
      setRetryErrorId(id);
      setRetryError(result.error ?? 'Gagal mengirim ulang laporan bug.');
    }
  }

  return (
    <>
      <ul className="flex flex-col gap-3">
        {items.map((report) => {
          const statusMeta = getBugReportStatusMeta(report.status);
          const issueUrl = getSafeBugReportIssueUrl(report);
          const canRetry = report.status === 'failed' && report.github_issue_url === null && onRetry !== undefined;
          const isRetrying = activeRetryingId === report.id;
          return (
            <li key={report.id}>
              <article className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground">
                      {report.code} · {formatBugReportDate(report.created_at)}
                    </p>
                    <h3 className="break-words text-sm font-semibold text-foreground">
                      {report.title}
                    </h3>
                  </div>
                  <Badge variant={statusMeta.variant} className="shrink-0">
                    {statusMeta.label}
                  </Badge>
                </div>
                <p className="text-xs font-medium text-muted-foreground">
                  Kategori: {getBugReportCategoryLabel(report.category)}
                </p>
                <BugReportDescription description={report.description} />
                {report.error_message !== null ? (
                  <p className="text-xs text-destructive-soft-foreground">{report.error_message}</p>
                ) : null}
                {retryErrorId === report.id && retryError !== null ? (
                  <p role="alert" className="text-xs text-destructive-soft-foreground">
                    {retryError}
                  </p>
                ) : null}
                {screenshotErrorId === report.id && screenshotError !== null ? (
                  <p role="alert" className="text-xs text-destructive-soft-foreground">
                    {screenshotError}
                  </p>
                ) : null}
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="min-w-0 break-all">ID permintaan: {report.request_id}</span>
                  {report.page_url !== null ? (
                    <span className="min-w-0 break-all">Halaman: {report.page_url}</span>
                  ) : null}
                  {report.screenshot !== null && onOpenScreenshot !== undefined ? (
                    <button
                      type="button"
                      onClick={() => void handleOpenScreenshot(report)}
                      disabled={openingScreenshotId !== null}
                      className="inline-flex min-h-11 min-w-0 max-w-full cursor-pointer items-center gap-1 text-left font-medium text-primary underline-offset-4 hover:text-primary/80 focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0"
                    >
                      {openingScreenshotId === report.id ? (
                        <Loader2Icon className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      ) : (
                        <ImageIcon className="size-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="min-w-0 truncate">
                        {openingScreenshotId === report.id
                          ? 'Membuka lampiran...'
                          : `Lihat lampiran (${report.screenshot.file_name})`}
                      </span>
                    </button>
                  ) : null}
                  {issueUrl !== null ? (
                    <a
                      href={issueUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none sm:min-h-0"
                    >
                      <span>
                        Issue GitHub
                        {report.github_issue_number !== null
                          ? ` #${report.github_issue_number}`
                          : ''}
                      </span>
                      <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
                {canRetry ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isRetrying || activeRetryingId !== null}
                      onClick={() => void handleRetry(report.id)}
                      className="min-h-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-9"
                    >
                      <RotateCcwIcon
                        className={isRetrying ? 'size-3.5 animate-spin motion-reduce:animate-none' : 'size-3.5'}
                        aria-hidden="true"
                      />
                      {isRetrying ? 'Mengirim ulang...' : 'Kirim ulang'}
                    </Button>
                  </div>
                ) : null}
              </article>
            </li>
          );
        })}
      </ul>
      <BugScreenshotPreviewDialog
        open={previewScreenshot !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewScreenshot(null);
          }
        }}
        src={previewScreenshot?.url ?? null}
        fileName={previewScreenshot?.fileName ?? 'screenshot'}
        fileSizeBytes={previewScreenshot?.fileSizeBytes}
        downloadUrl={previewScreenshot?.url ?? null}
      />
    </>
  );
}
