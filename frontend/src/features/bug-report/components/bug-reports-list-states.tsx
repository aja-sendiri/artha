import {
  AlertCircleIcon,
  BugIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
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
import type { BugReportResource } from '@/features/bug-report/types/schema';
import {
  formatBugReportDate,
  getBugReportStatusMeta,
  getSafeBugReportIssueUrl,
} from '@/features/bug-report/utils/bug-report-formatters';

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
}

export function BugReportsEmptyState({ onStartReport }: BugReportsEmptyStateProps) {
  return (
    <Empty className="rounded-xl border border-dashed border-border bg-card py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BugIcon className="size-5" aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>Belum ada laporan bug</EmptyTitle>
        <EmptyDescription>
          Laporan yang Anda kirim melalui formulir di atas akan tampil di sini beserta status
          dan tautan issue GitHub-nya.
        </EmptyDescription>
      </EmptyHeader>
      {onStartReport !== undefined ? (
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
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-destructive/30 bg-destructive/10 px-4 py-3"
    >
      <AlertDescription className="flex items-center gap-2 text-red-800 dark:text-red-200">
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

export interface BugReportListProps {
  readonly items: readonly BugReportResource[];
}

export function BugReportList({ items }: BugReportListProps) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((report) => {
        const statusMeta = getBugReportStatusMeta(report.status);
        const issueUrl = getSafeBugReportIssueUrl(report);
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
              <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                {report.description}
              </p>
              {report.error_message !== null ? (
                <p className="text-xs text-red-800 dark:text-red-200">{report.error_message}</p>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>ID permintaan: {report.request_id}</span>
                {issueUrl !== null ? (
                  <a
                    href={issueUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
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
            </article>
          </li>
        );
      })}
    </ul>
  );
}
