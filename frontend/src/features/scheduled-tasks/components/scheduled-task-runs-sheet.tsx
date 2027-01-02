import { useMemo } from 'react';
import { CheckSquareIcon, MessageSquareIcon, RefreshCwIcon, XIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import type {
  ScheduledTaskResource,
  ScheduledTaskRunResource,
} from '@/features/scheduled-tasks/types/schema';
import {
  buildConversationLink,
  formatRunDateTime,
  getRunStatusMeta,
  groupRunsByDate,
} from '@/features/scheduled-tasks/utils/schedule-presets';

export interface ScheduledTaskRunsSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly task: ScheduledTaskResource | null;
  readonly runs: readonly ScheduledTaskRunResource[];
  readonly total: number;
  readonly isLoading: boolean;
  readonly error: string | null;
  readonly onRefresh: () => void;
}

export function ScheduledTaskRunsSheet({
  open,
  onOpenChange,
  task,
  runs,
  total,
  isLoading,
  error,
  onRefresh,
}: ScheduledTaskRunsSheetProps) {
  const timezone = task?.timezone ?? 'Asia/Jakarta';
  const groupedRuns = useMemo(
    () => groupRunsByDate(runs, undefined, timezone),
    [runs, timezone],
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-lg"
      >
        <SheetHeader className="flex shrink-0 flex-row items-center justify-between gap-3 border-b border-border/60 px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate">{task?.name ?? 'Riwayat Eksekusi'}</SheetTitle>
            <SheetDescription>
              Menampilkan {runs.length} dari {total} eksekusi terakhir.
            </SheetDescription>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={isLoading || task === null}
              onClick={onRefresh}
              aria-label="Muat ulang riwayat"
              className="size-11 cursor-pointer text-muted-foreground hover:text-foreground disabled:cursor-not-allowed sm:size-9"
            >
              <RefreshCwIcon className={`size-4 ${isLoading ? 'animate-spin motion-reduce:animate-none' : ''}`} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Tutup"
              className="size-11 cursor-pointer text-muted-foreground hover:text-foreground sm:size-9"
            >
              <XIcon className="size-4" />
            </Button>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error !== null && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {isLoading ? (
            <div className="flex flex-col gap-3">
              {[0, 1, 2].map((index) => (
                <div key={index} className="rounded-lg border border-border p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-3.5 w-32 motion-reduce:animate-none" />
                    <Skeleton className="h-5 w-16 rounded-full motion-reduce:animate-none" />
                  </div>
                  <Skeleton className="mt-2.5 h-4 w-full motion-reduce:animate-none" />
                  <Skeleton className="mt-1.5 h-4 w-2/3 motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          ) : runs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-sm font-medium text-foreground">Belum ada riwayat eksekusi</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Klik tombol Jalankan untuk menguji jadwal ini sekarang.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {groupedRuns.map((group) => (
                <section key={group.label} className="space-y-2.5">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {group.label}
                  </h3>
                  <div className="flex flex-col gap-2.5">
                    {group.items.map((run) => {
                      const statusMeta = getRunStatusMeta(run.status);
                      const timestamp = run.started_at ?? run.scheduled_for ?? run.created_at;

                      return (
                        <div key={run.id} className="rounded-lg border border-border bg-card p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-muted-foreground">
                              {formatRunDateTime(timestamp, timezone)}
                            </span>
                            <span
                              className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${statusMeta.className}`}
                            >
                              {statusMeta.label}
                            </span>
                          </div>

                          {run.summary !== null && run.summary !== '' && (
                            <p className="mt-2 text-sm text-foreground">{run.summary}</p>
                          )}
                          {run.error_message !== null && run.error_message !== '' && (
                            <p className="mt-2 rounded-md bg-destructive-soft px-2.5 py-1.5 text-xs text-destructive-soft-foreground">
                              {run.error_message}
                            </p>
                          )}

                          {(run.conversation_id !== null || run.drafts_created > 0) && (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              {run.conversation_id !== null && (
                                <Button
                                  asChild
                                  variant="outline"
                                  size="sm"
                                  className="min-h-11 cursor-pointer md:min-h-8"
                                >
                                  <Link to={buildConversationLink(run.conversation_id)}>
                                    <MessageSquareIcon className="mr-1.5 size-3.5" />
                                    Buka Chat AI
                                  </Link>
                                </Button>
                              )}
                              {run.drafts_created > 0 && (
                                <Button
                                  asChild
                                  variant="secondary"
                                  size="sm"
                                  className="min-h-11 cursor-pointer md:min-h-8"
                                >
                                  <Link to="/approvals">
                                    <CheckSquareIcon className="mr-1.5 size-3.5" />
                                    {run.drafts_created} draf menunggu
                                  </Link>
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
