import { useCallback, useMemo, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ChatDraftCard } from '@/features/chat/components/chat-draft-card';
import type { ChatDraftSummary } from '@/features/chat/types/schema';

export interface ChatPendingDraftDockProps {
  readonly drafts: readonly ChatDraftSummary[];
  readonly workspaceId?: string | null;
  readonly onDecisionComplete?: () => void;
  readonly onDraftStatusChange?: (draftId: string, nextStatus: string) => void;
}

export function ChatPendingDraftDock({
  drafts,
  workspaceId = null,
  onDecisionComplete,
  onDraftStatusChange,
}: ChatPendingDraftDockProps) {
  const [resolvedStatuses, setResolvedStatuses] = useState<Readonly<Record<string, string>>>({});
  const [activeIndex, setActiveIndex] = useState(0);

  const pendingDrafts = useMemo(
    () =>
      drafts.filter((draft) => {
        if (draft.statusResolved === false) {
          return false;
        }
        const effectiveStatus = resolvedStatuses[draft.draftId] ?? draft.status;
        return effectiveStatus === 'pending_review';
      }),
    [drafts, resolvedStatuses],
  );

  const handleStatusResolved = useCallback(
    (draftId: string, nextStatus: string) => {
      setResolvedStatuses((prev) =>
        prev[draftId] === nextStatus ? prev : { ...prev, [draftId]: nextStatus },
      );
      onDraftStatusChange?.(draftId, nextStatus);
    },
    [onDraftStatusChange],
  );

  if (pendingDrafts.length === 0) {
    return null;
  }

  const safeIndex = Math.min(activeIndex, pendingDrafts.length - 1);
  const currentDraft = pendingDrafts[safeIndex]!;
  const hasMultiple = pendingDrafts.length > 1;

  return (
    <div
      role="region"
      aria-label="Draf aksi siap ditinjau"
      className="flex w-full flex-col gap-2 rounded-xl border border-border bg-card/95 px-3 py-2.5 shadow-xs backdrop-blur-xs"
    >
      {hasMultiple ? (
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-1.5">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {safeIndex + 1} dari {pendingDrafts.length}
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={safeIndex === 0}
              aria-label="Draf sebelumnya"
              onClick={() => setActiveIndex((prev) => Math.max(0, prev - 1))}
              className="size-11 cursor-pointer rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-auto disabled:cursor-not-allowed sm:size-7"
            >
              <ChevronLeftIcon className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={safeIndex >= pendingDrafts.length - 1}
              aria-label="Draf berikutnya"
              onClick={() =>
                setActiveIndex((prev) => Math.min(pendingDrafts.length - 1, prev + 1))
              }
              className="size-11 cursor-pointer rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-auto disabled:cursor-not-allowed sm:size-7"
            >
              <ChevronRightIcon className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      <ChatDraftCard
        key={currentDraft.draftId}
        draft={currentDraft}
        workspaceId={workspaceId}
        variant="dock"
        hidePendingBadge
        onDecisionComplete={onDecisionComplete}
        onStatusResolved={handleStatusResolved}
      />
    </div>
  );
}
