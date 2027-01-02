import { Link } from 'react-router';
import { ExternalLinkIcon, FileTextIcon, HistoryIcon, UserIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { ActionDraftDetail } from '@/features/approvals/types/schema';
import {
  extractAuditNote,
  formatAuditEventLabel,
  formatFileSizeId,
  getSafeSignedFileUrl,
} from '@/features/approvals/utils/approval-detail-helpers';
import { formatTimestampId } from '@/features/approvals/utils/approval-formatters';

export interface ApprovalDetailContextProps {
  readonly draft: ActionDraftDetail;
  readonly isDetailLoading: boolean;
}

export function ApprovalDetailContext({
  draft,
  isDetailLoading,
}: ApprovalDetailContextProps) {
  const contact = draft.contact ?? null;
  const contextFile = draft.context_file ?? null;
  const auditTrail = draft.audit_trail ?? [];
  const safeSignedUrl = getSafeSignedFileUrl(contextFile?.signed_url);
  const hasOriginChat =
    draft.agent_run_id !== null && draft.agent_run_id !== undefined;

  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-xs font-medium text-muted-foreground">Konteks &amp; Riwayat</h3>

      {isDetailLoading ? (
        <div className="flex flex-col gap-3" role="status" aria-live="polite" aria-busy="true">
          <span className="sr-only">Memuat relasi dan riwayat audit</span>
          <Skeleton className="h-4 w-2/5 rounded-sm motion-reduce:animate-none" />
          <Skeleton className="h-3.5 w-3/5 rounded-sm motion-reduce:animate-none" />
          <Skeleton className="h-3.5 w-1/2 rounded-sm motion-reduce:animate-none" />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {contact !== null && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <UserIcon className="size-3.5" aria-hidden="true" />
                <span>Kontak</span>
              </div>
              <p className="text-sm font-medium text-foreground">
                {contact.name}
                <span className="font-normal text-muted-foreground">
                  {' · '}
                  {contact.type === 'supplier' ? 'Pemasok' : 'Pelanggan'}
                </span>
              </p>
              {(contact.phone !== null || contact.email !== null) && (
                <p className="text-xs text-muted-foreground">
                  {[contact.phone, contact.email].filter((item) => item !== null).join(' · ')}
                </p>
              )}
            </div>
          )}

          {contextFile !== null && (
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <FileTextIcon className="size-3.5" aria-hidden="true" />
                  <span>Berkas</span>
                </div>
                <p className="truncate text-sm font-medium text-foreground">
                  {contextFile.file_name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {contextFile.mime_type ?? contextFile.source_type} ·{' '}
                  {formatFileSizeId(contextFile.file_size)}
                </p>
              </div>
              {safeSignedUrl !== null ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="min-h-11 w-full cursor-pointer sm:min-h-8 sm:w-auto"
                >
                  <a href={safeSignedUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLinkIcon data-icon="inline-start" />
                    Buka Berkas
                  </a>
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">
                  Tautan sementara tidak tersedia
                </span>
              )}
            </div>
          )}

          {hasOriginChat && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Dibuat dari Chat AI</span>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="min-h-11 cursor-pointer px-2 text-xs text-primary sm:min-h-8"
              >
                <Link to="/chat">Buka Chat AI</Link>
              </Button>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <HistoryIcon className="size-3.5" aria-hidden="true" />
              <span>Riwayat Audit</span>
            </div>
            {auditTrail.length > 0 ? (
              <ol className="flex flex-col gap-2.5">
                {auditTrail.map((entry) => {
                  const note = extractAuditNote(entry.metadata);
                  return (
                    <li key={entry.id} className="flex flex-col gap-0.5 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-foreground">
                          {formatAuditEventLabel(entry.event, entry.metadata)}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatTimestampId(entry.created_at)}
                        </span>
                      </div>
                      {note !== null && (
                        <p className="text-xs text-muted-foreground">{note}</p>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-xs text-muted-foreground">Belum ada catatan audit.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
