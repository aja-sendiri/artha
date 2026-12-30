import { ExternalLinkIcon } from 'lucide-react';
import { Link } from 'react-router';
import { DetailGrid, DetailItem } from '@/components/custom/detail-item';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { extractAuditNote, formatAuditEventLabel, formatTimestampId } from '@/features/approvals';
import type { AuditLogs } from '@/features/settings/types/schema';
import { normalizeUuidParam } from '@/lib/url-state';

export interface AuditLogDetailSheetProps {
  readonly item: AuditLogs['items'][number] | null;
  readonly onOpenChange: (open: boolean) => void;
}

const METADATA_LABELS: Readonly<Record<string, string>> = {
  email: 'Email',
  file_name: 'Nama file',
  mime_type: 'Tipe file',
  name: 'Nama',
  title: 'Judul',
  action_type: 'Jenis aksi',
  status: 'Status',
  reason: 'Alasan',
};

function readDisplayEntries(metadata: Record<string, unknown>) {
  const entries: Array<{ readonly label: string; readonly value: string }> = [];
  for (const [key, raw] of Object.entries(metadata)) {
    const label = METADATA_LABELS[key];
    if (label === undefined || raw === null || raw === undefined) continue;
    const value = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : null;
    if (value !== null && value.trim() !== '') {
      entries.push({ label, value });
    }
  }
  return entries;
}

export function AuditLogDetailSheet({ item, onOpenChange }: AuditLogDetailSheetProps) {
  const draftId = item !== null ? normalizeUuidParam(item.entity_id) : null;
  const hasDraftLink =
    item !== null && item.entity_type === 'action_draft' && item.draft_title !== null && draftId !== null;
  const note = item !== null ? extractAuditNote(item.metadata) : null;
  const displayEntries = item !== null ? readDisplayEntries(item.metadata) : [];

  return (
    <Sheet open={item !== null} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        {item !== null ? (
          <>
            <SheetHeader className="border-b border-border pb-4">
              <SheetTitle className="pr-8 text-base">
                {formatAuditEventLabel(item.event, item.metadata)}
              </SheetTitle>
              <SheetDescription className="tabular-nums">
                {formatTimestampId(item.created_at)}
              </SheetDescription>
            </SheetHeader>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              {item.draft_title !== null ? (
                <DetailItem label="Draf terkait" value={item.draft_title} fullWidth />
              ) : null}

              {note !== null ? (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-foreground">
                  {note}
                </div>
              ) : null}

              {displayEntries.length > 0 ? (
                <DetailGrid>
                  {displayEntries.map((entry) => (
                    <DetailItem
                      key={entry.label}
                      label={entry.label}
                      value={entry.value}
                      fullWidth={entry.value.length > 36}
                    />
                  ))}
                </DetailGrid>
              ) : note === null && item.draft_title === null ? (
                <p className="text-sm text-muted-foreground">
                  Tidak ada rincian tambahan untuk aktivitas ini.
                </p>
              ) : null}
            </div>

            {hasDraftLink && draftId !== null ? (
              <SheetFooter className="border-t border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
                <Button asChild className="min-h-11 w-full cursor-pointer sm:min-h-9">
                  <Link to={`/approvals?draft=${encodeURIComponent(draftId)}`}>
                    <ExternalLinkIcon data-icon="inline-start" />
                    Lihat draf persetujuan
                  </Link>
                </Button>
              </SheetFooter>
            ) : null}
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
