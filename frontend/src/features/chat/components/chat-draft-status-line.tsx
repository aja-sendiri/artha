import {
  AlertCircleIcon,
  CheckCircle2Icon,
  Loader2Icon,
  XCircleIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import type { ChatDraftSummary } from '@/features/chat/types/schema';
import { formatActionTypeLabel } from '@/features/chat/utils/chat-part-mapper';
import { cn } from '@/lib/utils';

export interface ChatDraftStatusLineProps {
  readonly draft: ChatDraftSummary;
  readonly className?: string;
}

interface StatusLineMeta {
  readonly label: string;
  readonly icon: 'loading' | 'success' | 'destructive';
  readonly textClassName: string;
  readonly detail?: string | null;
}

function resolveStatusLineMeta(
  draft: ChatDraftSummary,
  title: string,
): StatusLineMeta | null {
  if (draft.statusResolved === false || draft.status === null || draft.status === undefined) {
    return {
      label: 'Memeriksa status draf...',
      icon: 'loading',
      textClassName: 'text-muted-foreground',
    };
  }
  if (draft.status === 'pending_review') {
    return null;
  }
  if (draft.status === 'autoApproved' || (draft.autoApproved === true && (draft.status === 'approved' || draft.status === 'executing' || draft.status === 'executed'))) {
    return {
      label: `Draf disetujui otomatis: ${title}`,
      icon: 'success',
      textClassName: 'text-muted-foreground',
    };
  }
  if (draft.status === 'approved' || draft.status === 'executing') {
    return {
      label: `Draf disetujui & dijalankan: ${title}`,
      icon: 'loading',
      textClassName: 'text-muted-foreground',
    };
  }
  if (draft.status === 'executed') {
    return {
      label: `Draf selesai dijalankan: ${title}`,
      icon: 'success',
      textClassName: 'text-muted-foreground',
    };
  }
  if (draft.status === 'rejected') {
    return {
      label: `Draf ditolak: ${title}`,
      icon: 'destructive',
      textClassName: 'text-muted-foreground',
    };
  }
  if (draft.status === 'failed') {
    const errorDetail =
      typeof draft.executionError === 'string' && draft.executionError.trim() !== ''
        ? draft.executionError.trim()
        : null;
    return {
      label: `Draf gagal dijalankan: ${title}`,
      icon: 'destructive',
      textClassName: 'text-destructive',
      detail: errorDetail,
    };
  }
  return {
    label: `Status draf: ${title}`,
    icon: 'success',
    textClassName: 'text-muted-foreground',
  };
}

function StatusIcon({
  kind,
  isRejected,
}: {
  readonly kind: StatusLineMeta['icon'];
  readonly isRejected: boolean;
}) {
  if (kind === 'loading') {
    return (
      <Loader2Icon
        className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
        aria-hidden="true"
      />
    );
  }
  if (kind === 'destructive') {
    return isRejected ? (
      <XCircleIcon className="size-3.5 shrink-0 text-destructive" aria-hidden="true" />
    ) : (
      <AlertCircleIcon className="size-3.5 shrink-0 text-destructive" aria-hidden="true" />
    );
  }
  return <CheckCircle2Icon className="size-3.5 shrink-0 text-success" aria-hidden="true" />;
}

export function ChatDraftStatusLine({
  draft,
  className,
}: ChatDraftStatusLineProps) {
  const title = draft.title ?? formatActionTypeLabel(draft.actionType);
  const meta = resolveStatusLineMeta(draft, title);
  if (meta === null) {
    return null;
  }

  const isUnresolved =
    draft.statusResolved === false || draft.status === null || draft.status === undefined;
  const targetUrl = `/approvals?draft=${encodeURIComponent(draft.draftId)}`;

  return (
    <div
      role="status"
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-relaxed',
        meta.textClassName,
        className,
      )}
    >
      <StatusIcon kind={meta.icon} isRejected={draft.status === 'rejected'} />
      <span className="min-w-0 truncate">{meta.label}</span>
      {meta.detail ? (
        <span className="min-w-0 line-clamp-1 text-destructive">
          ({meta.detail})
        </span>
      ) : null}
      {!isUnresolved ? (
        <Link
          to={targetUrl}
          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-0"
        >
          Lihat
        </Link>
      ) : null}
    </div>
  );
}
