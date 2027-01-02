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
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item';
import { decideApproval, type ApprovalPermissionScope } from '@/features/approvals/api/decideApproval';
import { getApprovalById } from '@/features/approvals/api/getApprovalById';
import { APPROVALS_FALLBACK_POLL_MS } from '@/features/approvals/hooks/useApprovalsRealtime';
import { isManualOnlyExternalActionType } from '@/features/approvals/types/schema';
import { getMissingEmailWarning } from '@/features/approvals/utils/approval-detail-helpers';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { ChatDraftSummary } from '@/features/chat/types/schema';
import { formatActionTypeLabel } from '@/features/chat/utils/chat-part-mapper';

export interface ChatDraftCardProps {
  readonly draft: ChatDraftSummary;
  readonly workspaceId?: string | null;
  readonly onDecisionComplete?: () => void;
  readonly onStatusResolved?: (draftId: string, nextStatus: string) => void;
  readonly hidePendingBadge?: boolean;
  readonly variant?: 'default' | 'dock';
}

const BADGE_CLASS_BY_STATUS: Readonly<Record<string, string>> = {
  executed: 'border-success-border bg-success-soft text-success-soft-foreground',
  approved: 'border-primary/30 bg-accent text-accent-foreground',
  executing: 'border-primary/30 bg-accent text-accent-foreground',
  failed: '',
  rejected: '',
};

const BADGE_LABEL_BY_STATUS: Readonly<Record<string, string>> = {
  approved: 'Disetujui',
  executing: 'Sedang dijalankan',
  executed: 'Selesai',
  rejected: 'Ditolak',
  failed: 'Gagal dijalankan',
};

const TERMINAL_STATUSES = new Set(['executed', 'rejected', 'failed']);

function getBadgeLabel(status: string, autoApproved?: boolean): string {
  if (autoApproved && (status === 'approved' || status === 'executing' || status === 'executed')) {
    return 'Disetujui otomatis';
  }
  return BADGE_LABEL_BY_STATUS[status] ?? 'Menunggu persetujuan';
}

function getBadgeClassName(status: string): string {
  return BADGE_CLASS_BY_STATUS[status] ?? 'border-warning-border bg-warning-soft text-warning-soft-foreground';
}

export function ChatDraftCard({
  draft,
  workspaceId = null,
  onDecisionComplete,
  onStatusResolved,
  hidePendingBadge = false,
  variant = 'default',
}: ChatDraftCardProps) {
  const isUnresolved = draft.statusResolved === false;
  const fallbackStatus = isUnresolved ? null : (draft.status ?? 'pending_review');
  const initialNotice =
    !isUnresolved && fallbackStatus === 'failed' ? (draft.executionError ?? null) : null;
  const nextKey = `${draft.draftId}:${String(draft.statusResolved)}:${fallbackStatus ?? ''}:${draft.executionError ?? ''}`;
  const [status, setStatus] = useState<string | null>(fallbackStatus);
  const [prevKey, setPrevKey] = useState<string>(nextKey);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const mountedRef = useRef(true);
  const workspaceIdRef = useRef(workspaceId);
  const onStatusResolvedRef = useRef(onStatusResolved);
  const refreshAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    workspaceIdRef.current = workspaceId;
    onStatusResolvedRef.current = onStatusResolved;
  }, [onStatusResolved, workspaceId]);

  useEffect(() => {
    return () => {
      refreshAbortRef.current?.abort();
      refreshAbortRef.current = null;
    };
  }, [workspaceId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshAbortRef.current?.abort();
      refreshAbortRef.current = null;
    };
  }, []);

  if (prevKey !== nextKey) {
    setPrevKey(nextKey);
    setStatus(fallbackStatus);
    setNotice(initialNotice);
  }

  const refreshStatus = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      const originWorkspaceId = workspaceId;
      const isStale = () =>
        signal?.aborted === true ||
        !mountedRef.current ||
        workspaceIdRef.current !== originWorkspaceId;
      if (isStale()) {
        return false;
      }
      try {
        const latest = await getApprovalById(draft.draftId, signal, originWorkspaceId, {
          silent: true,
        });
        if (isStale()) {
          return false;
        }
        setStatus(latest.status);
        setNotice(
          latest.status === 'failed'
            ? (latest.execution_error ?? null)
            : getMissingEmailWarning(latest),
        );
        if (isUnresolved || latest.status !== draft.status) {
          onStatusResolvedRef.current?.(draft.draftId, latest.status);
        }
        return true;
      } catch {
        if (!isStale() && fallbackStatus !== null) {
          setStatus((prev) => prev ?? fallbackStatus);
        }
        return false;
      }
    },
    [draft.draftId, draft.status, fallbackStatus, isUnresolved, workspaceId],
  );

  const isHydratedTerminal =
    draft.statusResolved === true && fallbackStatus !== null && TERMINAL_STATUSES.has(fallbackStatus);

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
  const description = draft.summary ?? 'Draf aksi siap ditinjau sebelum dijalankan oleh sistem.';
  const targetUrl = `/approvals?draft=${encodeURIComponent(draft.draftId)}`;
  const isPending = status === 'pending_review';
  const showBadge = status !== null && !(hidePendingBadge && isPending);
  const isDock = variant === 'dock';
  const canPersistPermission =
    draft.actionType !== null &&
    draft.actionType !== undefined &&
    draft.actionType.trim() !== '' &&
    !isManualOnlyExternalActionType(draft.actionType.trim());

  const handleDecision = async (decision: 'approve' | 'reject', scope?: ApprovalPermissionScope) => {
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
      onStatusResolvedRef.current?.(draft.draftId, updated.status);
      onDecisionComplete?.();
    } catch (err: unknown) {
      if (isStale()) {
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        setErrorMessage('Sesi Anda telah berakhir. Silakan masuk kembali untuk memberi keputusan.');
      } else if (err instanceof ApiError && err.status === 409) {
        refreshAbortRef.current?.abort();
        const controller = new AbortController();
        refreshAbortRef.current = controller;
        const refreshed = await refreshStatus(controller.signal);
        if (refreshAbortRef.current === controller) {
          refreshAbortRef.current = null;
        }
        if (!refreshed && !isStale() && !controller.signal.aborted) {
          setErrorMessage('Status draf ini sudah berubah. Buka halaman Persetujuan untuk melihat status terbaru.');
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
      variant={isDock ? 'default' : 'outline'}
      className={cn(
        'w-full flex-col items-stretch',
        isDock
          ? 'gap-2.5 border-0 bg-transparent p-0'
          : 'gap-3 rounded-xl border-border bg-card p-3.5',
      )}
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
                <span role="status" className="text-xs text-muted-foreground">
                  Memeriksa status draf...
                </span>
              ) : showBadge ? (
                <Badge
                  variant={status === 'failed' || status === 'rejected' ? 'destructive' : 'outline'}
                  className={`text-[11px] ${getBadgeClassName(status)}`}
                >
                  {getBadgeLabel(status, draft.autoApproved)}
                </Badge>
              ) : null}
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

      {draft.duplicateWarning ? (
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
            className="min-h-11 cursor-pointer gap-1 disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-8"
          >
            <CheckIcon className="size-3.5" aria-hidden="true" />
            Izinkan sekali
          </Button>
          {canPersistPermission ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => void handleDecision('approve', 'session')}
                className="min-h-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-8"
              >
                Izinkan sesi ini
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => void handleDecision('approve', 'always')}
                className="min-h-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-8"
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
            className="min-h-11 cursor-pointer gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-8"
          >
            <XIcon className="size-3.5" aria-hidden="true" />
            Tolak
          </Button>
        </div>
      ) : null}
    </Item>
  );
}
