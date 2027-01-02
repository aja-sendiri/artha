import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckIcon,
  ClipboardCheckIcon,
  XIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import { Skeleton } from '@/components/ui/skeleton';
import {
  decideApproval,
  type ApprovalPermissionScope,
} from '@/features/approvals/api/decideApproval';
import { getApprovalById } from '@/features/approvals/api/getApprovalById';
import { APPROVALS_FALLBACK_POLL_MS } from '@/features/approvals/hooks/useApprovalsRealtime';
import { isManualOnlyExternalActionType } from '@/features/approvals/types/schema';
import { getMissingEmailWarning } from '@/features/approvals/utils/approval-detail-helpers';
import { ApiError } from '@/lib/api-client';
import type { ChatDraftSummary } from '@/features/chat/types/schema';
import { formatActionTypeLabel } from '@/features/chat/utils/chat-part-mapper';

export interface ChatDraftCardProps {
  readonly draft: ChatDraftSummary;
  readonly workspaceId?: string | null;
  readonly onDecisionComplete?: () => void;
}

function getStatusBadgeVariant(
  status: string | null | undefined,
): 'outline' | 'destructive' {
  if (status === 'failed' || status === 'rejected') {
    return 'destructive';
  }
  return 'outline';
}

function getStatusBadgeClassName(status: string | null | undefined): string {
  switch (status) {
    case 'executed':
      return 'border-success-border bg-success-soft text-success-soft-foreground';
    case 'approved':
    case 'executing':
      return 'border-primary/30 bg-accent text-accent-foreground';
    case 'failed':
    case 'rejected':
      return '';
    default:
      return 'border-warning-border bg-warning-soft text-warning-soft-foreground';
  }
}

function getStatusBadgeLabel(status: string | null | undefined, autoApproved?: boolean): string {
  if (autoApproved && (status === 'approved' || status === 'executing' || status === 'executed')) {
    return 'Disetujui otomatis';
  }
  switch (status) {
    case 'approved':
      return 'Disetujui';
    case 'executing':
      return 'Sedang dijalankan';
    case 'executed':
      return 'Selesai';
    case 'rejected':
      return 'Ditolak';
    case 'failed':
      return 'Gagal dijalankan';
    default:
      return 'Menunggu persetujuan';
  }
}

export function ChatDraftCard({
  draft,
  workspaceId = null,
  onDecisionComplete,
}: ChatDraftCardProps) {
  const isUnresolved = draft.statusResolved === false;
  const fallbackStatus = draft.status ?? 'pending_review';
  const initialStatus = isUnresolved ? null : fallbackStatus;
  const initialNotice =
    !isUnresolved && fallbackStatus === 'failed' ? (draft.executionError ?? null) : null;
  const nextKey = `${draft.draftId}:${String(draft.statusResolved)}:${fallbackStatus}:${draft.executionError ?? ''}`;
  const [status, setStatus] = useState<string | null>(initialStatus);
  const [prevKey, setPrevKey] = useState<string>(nextKey);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const mountedRef = useRef(true);
  const workspaceIdRef = useRef(workspaceId);
  useEffect(() => {
    workspaceIdRef.current = workspaceId;
  }, [workspaceId]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  if (prevKey !== nextKey) {
    setPrevKey(nextKey);
    setStatus(initialStatus);
    setNotice(initialNotice);
  }

  const refreshStatus = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      try {
        const latest = await getApprovalById(draft.draftId, signal, workspaceId, {
          silent: true,
        });
        if (signal?.aborted === true) {
          return false;
        }
        setStatus(latest.status);
        setNotice(
          latest.status === 'failed'
            ? (latest.execution_error ?? null)
            : getMissingEmailWarning(latest),
        );
        return true;
      } catch {
        if (signal?.aborted !== true) {
          setStatus((prev) => prev ?? fallbackStatus);
        }
        return false;
      }
    },
    [draft.draftId, fallbackStatus, workspaceId],
  );

  const isHydratedTerminal =
    draft.statusResolved === true &&
    (fallbackStatus === 'executed' ||
      fallbackStatus === 'rejected' ||
      fallbackStatus === 'failed');

  useEffect(() => {
    const controller = new AbortController();
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshStatus(controller.signal);
      }
    };
    if (!isHydratedTerminal) {
      refreshWhenVisible();
    }
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [isHydratedTerminal, refreshStatus]);

  const isRunning = status === 'approved' || status === 'executing';
  useEffect(() => {
    if (!isRunning) {
      return;
    }
    const controller = new AbortController();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshStatus(controller.signal);
      }
    }, APPROVALS_FALLBACK_POLL_MS);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [isRunning, refreshStatus]);

  const title = draft.title ?? formatActionTypeLabel(draft.actionType);
  const description =
    draft.summary ?? 'Draf aksi siap ditinjau sebelum dijalankan oleh sistem.';
  const targetUrl = `/approvals?draft=${encodeURIComponent(draft.draftId)}`;
  const isPending = status === 'pending_review';

  const handleDecision = async (
    decision: 'approve' | 'reject',
    scope?: ApprovalPermissionScope,
  ) => {
    if (submitting) {
      return;
    }
    const originWorkspaceId = workspaceId;
    setSubmitting(true);
    setErrorMessage(null);
    const isStale = () => !mountedRef.current || workspaceIdRef.current !== originWorkspaceId;
    try {
      const updated = await decideApproval(
        draft.draftId,
        decision,
        undefined,
        originWorkspaceId,
        null,
        scope,
      );
      if (isStale()) {
        return;
      }
      setStatus(updated.status);
      setNotice(null);
      onDecisionComplete?.();
    } catch (err: unknown) {
      if (isStale()) {
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        setErrorMessage('Sesi Anda telah berakhir. Silakan masuk kembali untuk memberi keputusan.');
      } else if (err instanceof ApiError && err.status === 409) {
        if (!(await refreshStatus())) {
          if (!isStale()) {
            setErrorMessage('Status draf ini sudah berubah. Buka halaman Persetujuan untuk melihat status terbaru.');
          }
        }
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : 'Gagal mengirim keputusan persetujuan.',
        );
      }
    } finally {
      if (!isStale()) {
        setSubmitting(false);
      }
    }
  };

  return (
    <Item
      variant="outline"
      className="w-full flex-col items-stretch gap-3 rounded-xl border-border bg-card p-3.5"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <ItemMedia
            variant="icon"
            className="mt-0.5 size-9 shrink-0 rounded-lg bg-accent text-accent-foreground"
          >
            <ClipboardCheckIcon className="size-4" aria-hidden="true" />
          </ItemMedia>
          <ItemContent className="min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <ItemTitle className="line-clamp-1 text-sm font-semibold text-foreground">
                {title}
              </ItemTitle>
              {status === null ? (
                <Skeleton className="h-5 w-24 rounded-full motion-reduce:animate-none" />
              ) : (
                <Badge
                  variant={getStatusBadgeVariant(status)}
                  className={`text-[11px] ${getStatusBadgeClassName(status)}`}
                >
                  {getStatusBadgeLabel(status, draft.autoApproved)}
                </Badge>
              )}
            </div>
            <ItemDescription className="line-clamp-2 text-xs text-muted-foreground">
              {formatActionTypeLabel(draft.actionType)} · {description}
            </ItemDescription>
          </ItemContent>
        </div>

        <Button
          asChild
          variant="outline"
          size="sm"
          className="min-h-11 w-full shrink-0 justify-center gap-1.5 sm:min-h-8 sm:w-auto"
        >
          <Link to={targetUrl}>
            Buka di Persetujuan
            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </div>

      {draft.duplicateWarning !== null && draft.duplicateWarning !== undefined && draft.duplicateWarning !== '' ? (
        <Alert variant="destructive" className="py-2">
          <AlertTriangleIcon className="size-4" aria-hidden="true" />
          <AlertDescription className="text-xs">{draft.duplicateWarning}</AlertDescription>
        </Alert>
      ) : null}

      {notice !== null ? (
        <Alert variant="warning" className="py-2">
          <AlertTriangleIcon className="size-4" aria-hidden="true" />
          <AlertDescription className="text-xs">{notice}</AlertDescription>
        </Alert>
      ) : null}

      {errorMessage !== null ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {errorMessage}
        </p>
      ) : null}

      {isPending ? (
        <div className="flex flex-wrap gap-2 border-t border-border/60 pt-2.5">
          <Button
            type="button"
            size="sm"
            disabled={submitting}
            onClick={() => void handleDecision('approve', 'once')}
            className="min-h-11 cursor-pointer gap-1 disabled:cursor-not-allowed sm:min-h-8"
          >
            <CheckIcon className="size-3.5" aria-hidden="true" />
            Izinkan sekali
          </Button>
          {!isManualOnlyExternalActionType(draft.actionType ?? '') ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => void handleDecision('approve', 'session')}
                className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-8"
              >
                Izinkan sesi ini
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => void handleDecision('approve', 'always')}
                className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-8"
              >
                Selalu izinkan
              </Button>
            </>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={submitting}
            onClick={() => void handleDecision('reject')}
            className="min-h-11 cursor-pointer gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed sm:min-h-8"
          >
            <XIcon className="size-3.5" aria-hidden="true" />
            Tolak
          </Button>
        </div>
      ) : null}
    </Item>
  );
}
