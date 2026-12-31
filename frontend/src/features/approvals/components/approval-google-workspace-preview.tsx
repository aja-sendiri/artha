import { ExternalLinkIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { getSafeSignedFileUrl } from '@/features/approvals/utils/approval-detail-helpers';
import type { ActionDraft } from '@/features/approvals/types/schema';

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '-';
  }
  return String(value);
}

function readMatrix(raw: unknown): readonly (readonly unknown[])[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((row): row is readonly unknown[] => Array.isArray(row));
}

function renderMatrixTable(rows: readonly (readonly unknown[])[], caption: string) {
  if (rows.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-medium text-muted-foreground">{caption}</p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-xs">
          <tbody className="divide-y divide-border">
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="divide-x divide-border">
                {row.map((cell, colIndex) => (
                  <td key={colIndex} className="px-2.5 py-1.5 font-mono text-foreground">
                    {formatCell(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ApprovalGoogleWorkspacePreview({ draft }: { readonly draft: ActionDraft }) {
  const payload = draft.payload ?? {};
  const fileName = typeof payload.file_name === 'string' ? payload.file_name : null;
  const webViewLink =
    typeof payload.web_view_link === 'string'
      ? getSafeSignedFileUrl(payload.web_view_link)
      : null;
  const range = typeof payload.range === 'string' ? payload.range : null;

  const isSheet = draft.action_type.startsWith('google_sheet_');

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {isSheet ? <Badge variant="outline">Mode aman: RAW</Badge> : null}
        <Badge variant="outline">Wajib persetujuan manual</Badge>
        {range !== null ? <Badge variant="secondary">Range: {range}</Badge> : null}
        {webViewLink !== null ? (
          <a
            href={webViewLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline sm:min-h-0"
          >
            <span className="truncate">{fileName ?? 'Buka file di Google'}</span>
            <ExternalLinkIcon className="size-3 shrink-0" aria-hidden="true" />
          </a>
        ) : fileName !== null ? (
          <span className="text-xs text-muted-foreground">{fileName}</span>
        ) : null}
      </div>

      {draft.action_type === 'google_sheet_create' ? (
        <>
          <p className="text-sm text-foreground">
            Membuat spreadsheet baru: <strong>{String(payload.title ?? '-')}</strong>
          </p>
          {renderMatrixTable(readMatrix(payload.initial_rows), 'Baris awal')}
        </>
      ) : null}

      {draft.action_type === 'google_sheet_append_rows'
        ? renderMatrixTable(readMatrix(payload.rows), 'Baris yang akan ditambahkan')
        : null}

      {draft.action_type === 'google_sheet_update_range' ? (
        <div className="flex flex-col gap-3">
          {renderMatrixTable(readMatrix(payload.before_values), 'Nilai sebelumnya')}
          {renderMatrixTable(readMatrix(payload.values), 'Nilai baru')}
        </div>
      ) : null}

      {draft.action_type === 'google_doc_create' ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-foreground">
            Membuat dokumen baru: <strong>{String(payload.title ?? '-')}</strong>
          </p>
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm leading-relaxed text-foreground whitespace-pre-wrap break-words">
            {typeof payload.content === 'string' && payload.content !== ''
              ? payload.content
              : 'Dokumen kosong.'}
          </div>
        </div>
      ) : null}

      {draft.action_type === 'google_doc_edit_text' ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            Mode edit: {payload.edit_mode === 'replace' ? 'Ganti teks' : 'Tambahkan di akhir dokumen'}
          </p>
          {payload.edit_mode === 'replace' && typeof payload.find_text === 'string' ? (
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground whitespace-pre-wrap break-words">
              Cari: {payload.find_text}
            </div>
          ) : null}
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm leading-relaxed text-foreground whitespace-pre-wrap break-words">
            {typeof payload.text === 'string' ? payload.text : '-'}
          </div>
        </div>
      ) : null}
    </div>
  );
}
