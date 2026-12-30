import { ChevronRightIcon } from 'lucide-react';
import googleDocsIcon from '@/assets/integrations/google-docs.svg';
import googleSheetsIcon from '@/assets/integrations/google-sheets.svg';
import { StatusBadge } from '@/components/custom/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type {
  GoogleDriveFileResource,
  GoogleDriveSyncStatus,
} from '@/features/files/api/googleWorkspaceFiles';
import { formatFileRelativeDate } from '@/features/files/utils/files-formatters';

const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

const SYNC_BADGE_MAP: Record<
  GoogleDriveSyncStatus,
  { readonly status: 'completed' | 'pending' | 'failed'; readonly label: string }
> = {
  synced: { status: 'completed', label: 'Tersinkron' },
  pending: { status: 'pending', label: 'Menyinkronkan' },
  access_revoked: { status: 'failed', label: 'Akses dicabut' },
  not_found: { status: 'failed', label: 'Tidak ditemukan' },
  error: { status: 'failed', label: 'Gagal sinkron' },
};

export interface GoogleDriveFilesSectionProps {
  readonly workspaceId: string | null;
  readonly files: readonly GoogleDriveFileResource[];
  readonly error?: string | null | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onSelect: (file: GoogleDriveFileResource) => void;
}

export function GoogleDriveFilesSection({
  workspaceId,
  files,
  error = null,
  onRetry,
  onSelect,
}: GoogleDriveFilesSectionProps) {
  if (workspaceId === null || (files.length === 0 && error === null)) {
    return null;
  }

  return (
    <section aria-label="File Google Drive tertaut" className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">
          Tautan Google Drive ({files.length})
        </h2>
      </div>

      {error !== null ? (
        <Alert
          variant="destructive"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <AlertDescription>{error}</AlertDescription>
          {onRetry !== undefined ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetry}
              className="min-h-11 cursor-pointer sm:min-h-8"
            >
              Coba lagi
            </Button>
          ) : null}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {files.map((file) => {
          const isSheet = file.mime_type === GOOGLE_SHEET_MIME;
          const badge = SYNC_BADGE_MAP[file.sync_status];

          return (
            <article
              key={file.id}
              className="group relative flex min-h-18 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors duration-150 hover:border-foreground/20 motion-reduce:transition-none"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card p-2 shadow-2xs">
                <img
                  src={isSheet ? googleSheetsIcon : googleDocsIcon}
                  alt=""
                  aria-hidden="true"
                  className="size-6 object-contain"
                />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelect(file)}
                    className="min-w-0 cursor-pointer truncate text-left text-sm font-medium text-foreground outline-none transition-colors duration-150 group-hover:text-primary after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset motion-reduce:transition-none"
                  >
                    {file.file_name}
                  </button>
                  <StatusBadge status={badge.status} label={badge.label} />
                </div>
                <span className="truncate text-xs text-muted-foreground">
                  {isSheet ? 'Google Sheets' : 'Google Docs'}
                  {file.last_synced_at !== null
                    ? ` · ${formatFileRelativeDate(file.last_synced_at)}`
                    : ' · Menunggu sinkronisasi'}
                </span>
              </div>
              <ChevronRightIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none"
              />
            </article>
          );
        })}
      </div>
    </section>
  );
}
