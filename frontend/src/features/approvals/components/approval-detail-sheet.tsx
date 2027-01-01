import { useState } from 'react';
import {
  AlertCircleIcon,
  CheckIcon,
  Loader2Icon,
  PencilIcon,
  RotateCcwIcon,
  Trash2Icon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmActionDialog } from '@/components/custom/confirm-action-dialog';
import { DetailGrid, DetailItem } from '@/components/custom/detail-item';
import { StatusBadge, type SemanticStatus } from '@/components/custom/status-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsMobile } from '@/hooks/use-mobile';
import { deleteApproval } from '@/features/approvals/api/deleteApproval';
import type { ApprovalDecision } from '@/features/approvals/hooks/useApprovals';
import type { ActionDraft, ActionDraftDetail, ApprovalStatus } from '@/features/approvals/types/schema';
import {
  formatTimestampId,
  resolveCanonicalActionLabel,
  resolveDraftRiskLevel,
} from '@/features/approvals/utils/approval-formatters';
import { getMissingEmailWarning } from '@/features/approvals/utils/approval-detail-helpers';
import { canEditApprovalDraft } from '@/features/approvals/utils/approval-edit';
import { ApprovalDetailContext } from '@/features/approvals/components/approval-detail-context';
import { ApprovalEditForm } from '@/features/approvals/components/approval-edit-form';
import { ApprovalPayloadPreview } from '@/features/approvals/components/approval-payload-preview';

export interface ApprovalDetailSheetProps {
  readonly open: boolean;
  readonly draft: ActionDraftDetail | null;
  readonly isLoading: boolean;
  readonly isRelationsLoading?: boolean;
  readonly errorMessage: string | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onRequestDecision: (draft: ActionDraft, decision: ApprovalDecision) => void;
  readonly onRetryDraft: (draft: ActionDraft) => void;
  readonly isRetrying: boolean;
  readonly workspaceId: string | null;
  readonly onDraftSaved: (draft: ActionDraft) => void;
  readonly onDraftDeleted?: (draftId: string) => void;
}

const STATUS_TO_SEMANTIC: Record<ApprovalStatus, SemanticStatus> = {
  pending_review: 'pending',
  approved: 'approved',
  executing: 'executing',
  rejected: 'rejected',
  executed: 'completed',
  failed: 'failed',
};

export function ApprovalDetailSheet({
  open,
  draft,
  isLoading,
  isRelationsLoading = false,
  errorMessage,
  onOpenChange,
  onRequestDecision,
  onRetryDraft,
  isRetrying,
  workspaceId,
  onDraftSaved,
  onDraftDeleted,
}: ApprovalDetailSheetProps) {
  const isMobile = useIsMobile();
  const isPending = draft?.status === 'pending_review';
  const isRejected = draft?.status === 'rejected';
  const isFailed = draft?.status === 'failed';
  const isExecuting = draft?.status === 'executing';
  const canEdit = canEditApprovalDraft(draft);
  const canDelete = isPending || isRejected;
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const emailWarning = draft === null ? null : getMissingEmailWarning(draft);
  const isEditing = open && canEdit && draft !== null && draft.id === editingDraftId;
  const riskLevel = draft === null ? null : resolveDraftRiskLevel(draft);
  const hasReviewedAt = draft?.reviewed_at !== null && draft?.reviewed_at !== undefined;
  const hasExecutedAt = draft?.executed_at !== null && draft?.executed_at !== undefined;

  const handleConfirmDelete = async () => {
    if (draft === null || isDeleting) {
      return;
    }
    setConfirmDeleteOpen(false);
    setIsDeleting(true);
    try {
      await deleteApproval(draft.id, workspaceId);
      toast.success('Draf dihapus', { description: draft.title });
      onDraftDeleted?.(draft.id);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus draf.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        setEditingDraftId(null);
        onOpenChange(nextOpen);
      }}
    >
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={
          isMobile
            ? 'max-h-[90dvh] w-full gap-0 overflow-hidden rounded-t-2xl border-t p-0'
            : 'w-full gap-0 p-0 sm:max-w-lg'
        }
      >
        {isMobile && (
          <div
            aria-hidden="true"
            className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-muted"
          />
        )}
        <SheetHeader className="border-b border-border pr-12">
          {draft !== null ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  status={STATUS_TO_SEMANTIC[draft.status]}
                  {...(isExecuting
                    ? {
                        label: 'Sedang dieksekusi',
                        icon: Loader2Icon,
                        iconClassName: 'animate-spin motion-reduce:animate-none',
                      }
                    : {})}
                />
                <span className="text-xs text-muted-foreground">
                  {resolveCanonicalActionLabel(draft.action_type)}
                  {riskLevel === 'high' ? ' · Risiko tinggi' : ''}
                </span>
              </div>
              <SheetTitle>{draft.title}</SheetTitle>
              {draft.summary !== null ? (
                <SheetDescription>{draft.summary}</SheetDescription>
              ) : null}
            </div>
          ) : (
            <>
              <SheetTitle>Detail Persetujuan</SheetTitle>
              <SheetDescription>
                {isLoading
                  ? 'Memuat rincian usulan aksi.'
                  : 'Rincian draf tidak dapat ditampilkan.'}
              </SheetDescription>
            </>
          )}
        </SheetHeader>

        {isEditing && (
          <ApprovalEditForm
            key={draft.id}
            draft={draft}
            workspaceId={workspaceId}
            onCancel={() => setEditingDraftId(null)}
            onSaved={(updated) => {
              setEditingDraftId(null);
              onDraftSaved(updated);
            }}
          />
        )}

        <div className="flex-1 overflow-y-auto p-4" hidden={isEditing}>
          {isLoading && (
            <div className="flex flex-col gap-5" role="status" aria-live="polite" aria-busy="true">
              <span className="sr-only">Memuat detail persetujuan</span>
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-muted-foreground">Ringkasan</span>
                <Skeleton className="h-4 w-full rounded-sm motion-reduce:animate-none" />
                <Skeleton className="h-4 w-4/5 rounded-sm motion-reduce:animate-none" />
              </div>
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <span className="text-xs font-medium text-muted-foreground">Rincian Usulan</span>
                <Skeleton className="h-3.5 w-3/5 rounded-sm motion-reduce:animate-none" />
                <Skeleton className="h-3.5 w-2/5 rounded-sm motion-reduce:animate-none" />
              </div>
            </div>
          )}

          {!isLoading && errorMessage !== null && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>Gagal memuat detail</AlertTitle>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          {!isLoading && errorMessage === null && draft !== null && (
            <div className="flex flex-col gap-5">
              {draft.duplicate_warning !== null && (
                <Alert variant="warning">
                  <TriangleAlertIcon />
                  <AlertTitle>Potensi duplikat</AlertTitle>
                  <AlertDescription>{draft.duplicate_warning}</AlertDescription>
                </Alert>
              )}

              {emailWarning !== null && (
                <Alert variant="warning">
                  <TriangleAlertIcon />
                  <AlertTitle>Email tidak akan terkirim</AlertTitle>
                  <AlertDescription>{emailWarning}</AlertDescription>
                </Alert>
              )}

              {draft.status === 'failed' &&
                draft.execution_error !== undefined &&
                draft.execution_error !== null && (
                  <Alert variant="destructive">
                    <AlertCircleIcon />
                    <AlertTitle>Eksekusi gagal</AlertTitle>
                    <AlertDescription>{draft.execution_error}</AlertDescription>
                  </Alert>
                )}

              {draft.status === 'rejected' &&
                draft.rejection_reason !== undefined &&
                draft.rejection_reason !== null && (
                  <Alert>
                    <AlertTitle>Alasan penolakan</AlertTitle>
                    <AlertDescription>{draft.rejection_reason}</AlertDescription>
                  </Alert>
                )}

              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium text-foreground">Rincian Aksi</h3>
                <ApprovalPayloadPreview draft={draft} />
              </section>

              <Separator />

              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-medium text-muted-foreground">Waktu</h3>
                <DetailGrid>
                  <DetailItem label="Dibuat" value={formatTimestampId(draft.created_at)} />
                  {hasReviewedAt && (
                    <DetailItem label="Ditinjau" value={formatTimestampId(draft.reviewed_at)} />
                  )}
                  {hasExecutedAt && (
                    <DetailItem label="Dieksekusi" value={formatTimestampId(draft.executed_at)} />
                  )}
                  {(draft.retry_count ?? 0) > 0 && (
                    <DetailItem
                      label="Percobaan Ulang"
                      value={String(draft.retry_count)}
                      mono
                    />
                  )}
                </DetailGrid>
              </section>

              <Separator />

              <ApprovalDetailContext draft={draft} isDetailLoading={isRelationsLoading} />
            </div>
          )}
        </div>

        {(isPending || isFailed || canDelete) && !isEditing && (
          <SheetFooter
            className={
              isMobile
                ? 'border-t border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]'
                : 'border-t border-border sm:flex-row sm:justify-end'
            }
          >
            {isPending && (
              <div
                className={
                  isMobile
                    ? 'grid grid-cols-2 gap-2'
                    : 'flex w-full items-center justify-between gap-2'
                }
              >
                <div className={isMobile ? 'col-span-2 grid grid-cols-2 gap-2' : 'flex items-center gap-1.5'}>
                  <Button
                    type="button"
                    variant="ghost"
                    size={isMobile ? 'default' : 'icon'}
                    disabled={isDeleting}
                    aria-label="Hapus draf"
                    title="Hapus draf"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className={
                      isMobile
                        ? 'min-h-11 cursor-pointer text-destructive hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed'
                        : 'size-9 cursor-pointer text-destructive hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed'
                    }
                  >
                    <Trash2Icon data-icon={isMobile ? 'inline-start' : undefined} />
                    {isMobile ? (isDeleting ? 'Menghapus...' : 'Hapus') : null}
                  </Button>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="outline"
                      size={isMobile ? 'default' : 'sm'}
                      onClick={() => setEditingDraftId(draft.id)}
                      className="min-h-11 cursor-pointer sm:min-h-9"
                    >
                      <PencilIcon data-icon="inline-start" />
                      {isMobile ? 'Edit draf' : 'Edit'}
                    </Button>
                  )}
                </div>
                <div className={isMobile ? 'col-span-2 grid grid-cols-2 gap-2' : 'flex items-center gap-2'}>
                  <Button
                    type="button"
                    variant="outline"
                    size={isMobile ? 'default' : 'sm'}
                    onClick={() => onRequestDecision(draft, 'reject')}
                    className="min-h-11 cursor-pointer sm:min-h-9"
                  >
                    <XIcon data-icon="inline-start" />
                    Tolak
                  </Button>
                  <Button
                    type="button"
                    variant="default"
                    size={isMobile ? 'default' : 'sm'}
                    onClick={() => onRequestDecision(draft, 'approve')}
                    className="min-h-11 cursor-pointer sm:min-h-9"
                  >
                    <CheckIcon data-icon="inline-start" />
                    Setujui
                  </Button>
                </div>
              </div>
            )}
            {isRejected && (
              <Button
                type="button"
                variant="outline"
                disabled={isDeleting}
                onClick={() => setConfirmDeleteOpen(true)}
                className="min-h-11 w-full cursor-pointer text-destructive hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed sm:min-h-9 sm:w-auto"
              >
                <Trash2Icon data-icon="inline-start" />
                {isDeleting ? 'Menghapus...' : 'Hapus draf'}
              </Button>
            )}
            {isFailed && (
              <Button
                type="button"
                variant="outline"
                disabled={isRetrying}
                onClick={() => onRetryDraft(draft)}
                className="min-h-11 w-full cursor-pointer sm:min-h-9 sm:w-auto"
              >
                {isRetrying ? (
                  <Loader2Icon data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />
                ) : (
                  <RotateCcwIcon data-icon="inline-start" />
                )}
                {isRetrying ? 'Menjadwalkan ulang' : 'Coba Lagi'}
              </Button>
            )}
          </SheetFooter>
        )}
      </SheetContent>
      <ConfirmActionDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Hapus draf persetujuan?"
        description={
          draft !== null
            ? `Draf "${draft.title}" akan dihapus secara permanen. Riwayat penghapusan tetap tercatat di Audit Log.`
            : ''
        }
        confirmLabel="Hapus draf"
        variant="destructive"
        onConfirm={() => void handleConfirmDelete()}
      />
    </Sheet>
  );
}
