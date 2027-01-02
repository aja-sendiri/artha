import {
  DownloadIcon,
  ExternalLinkIcon,
  MessageSquareTextIcon,
  RefreshCwIcon,
  Trash2Icon,
  UnlinkIcon,
} from 'lucide-react';
import googleDocsIcon from '@/assets/integrations/google-docs.svg';
import googleSheetsIcon from '@/assets/integrations/google-sheets.svg';
import { DetailGrid, DetailItem } from '@/components/custom/detail-item';
import { StatusBadge } from '@/components/custom/status-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { getSafeSignedFileUrl } from '@/features/approvals/utils/approval-detail-helpers';
import type { ContextFileResource } from '@/features/chat/types/schema';
import {
  formatFileSize,
  formatFriendlyFileType,
} from '@/features/chat/utils/chat-commands';
import type {
  GoogleDriveFileResource,
  GoogleDriveSyncStatus,
} from '@/features/files/api/googleWorkspaceFiles';
import { FileSourceIcon } from '@/features/files/components/file-source-icon';
import {
  FILE_FAILED_HINT,
  formatFileFullDateTime,
  formatFileRelativeDate,
  getFileStatusBadgeConfig,
  isFileDownloadable,
} from '@/features/files/utils/files-formatters';
import { getGoogleDriveDownloadExtension } from '@/features/files/utils/unified-files';

const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

const DRIVE_SYNC_BADGE: Record<
  GoogleDriveSyncStatus,
  { readonly status: 'completed' | 'pending' | 'failed'; readonly label: string }
> = {
  synced: { status: 'completed', label: 'Tersinkron' },
  pending: { status: 'pending', label: 'Menyinkronkan' },
  access_revoked: { status: 'failed', label: 'Akses dicabut' },
  not_found: { status: 'failed', label: 'Tidak ditemukan' },
  error: { status: 'failed', label: 'Gagal sinkron' },
};

export type SelectedFileDetail =
  | { readonly kind: 'context'; readonly file: ContextFileResource }
  | { readonly kind: 'drive'; readonly file: GoogleDriveFileResource };

export interface FileDetailSheetProps {
  readonly selected: SelectedFileDetail | null;
  readonly isBusy: boolean;
  readonly isDownloadingDrive?: boolean;
  readonly isSyncing: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onDownload: (file: ContextFileResource) => void;
  readonly onRequestDelete: (file: ContextFileResource) => void;
  readonly onDownloadDrive?: (file: GoogleDriveFileResource) => void;
  readonly onEditDriveWithAi?: (file: GoogleDriveFileResource) => void;
  readonly onSyncDrive: (file: GoogleDriveFileResource) => void;
  readonly onRelinkDrive: () => void;
  readonly onRequestUnlinkDrive: (file: GoogleDriveFileResource) => void;
}

export function FileDetailSheet({
  selected,
  isBusy,
  isDownloadingDrive = false,
  isSyncing,
  onOpenChange,
  onDownload,
  onRequestDelete,
  onDownloadDrive,
  onEditDriveWithAi,
  onSyncDrive,
  onRelinkDrive,
  onRequestUnlinkDrive,
}: FileDetailSheetProps) {
  return (
    <Sheet open={selected !== null} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        {selected?.kind === 'context' ? (
          <ContextFileSheetBody
            file={selected.file}
            isBusy={isBusy}
            onDownload={onDownload}
            onRequestDelete={(file) => {
              onOpenChange(false);
              onRequestDelete(file);
            }}
          />
        ) : null}
        {selected?.kind === 'drive' ? (
          <DriveFileSheetBody
            file={selected.file}
            isBusy={isBusy}
            isDownloading={isDownloadingDrive}
            isSyncing={isSyncing}
            onDownload={onDownloadDrive}
            onEditWithAi={(file) => {
              onOpenChange(false);
              onEditDriveWithAi?.(file);
            }}
            onSync={onSyncDrive}
            onRelink={onRelinkDrive}
            onRequestUnlink={(file) => {
              onOpenChange(false);
              onRequestUnlinkDrive(file);
            }}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function ContextFileSheetBody({
  file,
  isBusy,
  onDownload,
  onRequestDelete,
}: {
  readonly file: ContextFileResource;
  readonly isBusy: boolean;
  readonly onDownload: (file: ContextFileResource) => void;
  readonly onRequestDelete: (file: ContextFileResource) => void;
}) {
  const statusConfig = getFileStatusBadgeConfig(file.ai_status);
  const canDownload = isFileDownloadable(file);

  return (
    <>
      <SheetHeader className="border-b border-border pb-4">
        <div className="flex items-start gap-3 pr-8">
          <FileSourceIcon sourceType={file.source_type} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle className="break-words text-base">{file.file_name}</SheetTitle>
            <SheetDescription>
              {formatFriendlyFileType(file.file_name, file.mime_type)} ·{' '}
              {formatFileSize(file.file_size) || '-'}
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <div className="flex items-center gap-2">
          <StatusBadge status={statusConfig.status} label={statusConfig.label} />
        </div>

        {file.ai_status === 'failed' ? (
          <Alert variant="destructive">
            <AlertTitle>Pembacaan AI gagal</AlertTitle>
            <AlertDescription>{FILE_FAILED_HINT}</AlertDescription>
          </Alert>
        ) : null}

        <DetailGrid>
          <DetailItem
            label="Tipe berkas"
            value={formatFriendlyFileType(file.file_name, file.mime_type)}
          />
          <DetailItem label="Ukuran" value={formatFileSize(file.file_size) || '-'} />
          <DetailItem
            label="Diunggah"
            value={formatFileFullDateTime(file.created_at) || formatFileRelativeDate(file.created_at)}
            fullWidth
          />
        </DetailGrid>
      </div>

      <SheetFooter className="border-t border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={!canDownload || isBusy}
            onClick={() => onDownload(file)}
            className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
          >
            <DownloadIcon data-icon="inline-start" />
            Unduh
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={isBusy}
            onClick={() => onRequestDelete(file)}
            className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
          >
            <Trash2Icon data-icon="inline-start" />
            Hapus
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}

function DriveFileSheetBody({
  file,
  isBusy,
  isDownloading,
  isSyncing,
  onDownload,
  onEditWithAi,
  onSync,
  onRelink,
  onRequestUnlink,
}: {
  readonly file: GoogleDriveFileResource;
  readonly isBusy: boolean;
  readonly isDownloading: boolean;
  readonly isSyncing: boolean;
  readonly onDownload?: ((file: GoogleDriveFileResource) => void) | undefined;
  readonly onEditWithAi?: ((file: GoogleDriveFileResource) => void) | undefined;
  readonly onSync: (file: GoogleDriveFileResource) => void;
  readonly onRelink: () => void;
  readonly onRequestUnlink: (file: GoogleDriveFileResource) => void;
}) {
  const isSheet = file.mime_type === GOOGLE_SHEET_MIME;
  const badge = DRIVE_SYNC_BADGE[file.sync_status];
  const downloadExt = getGoogleDriveDownloadExtension(file);
  const needsRelink =
    file.sync_status === 'access_revoked' || file.sync_status === 'not_found';

  return (
    <>
      <SheetHeader className="border-b border-border pb-4">
        <div className="flex items-start gap-3 pr-8">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card p-2 shadow-2xs">
            <img
              src={isSheet ? googleSheetsIcon : googleDocsIcon}
              alt=""
              aria-hidden="true"
              className="size-6 object-contain"
            />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle className="break-words text-base">{file.file_name}</SheetTitle>
            <SheetDescription>{isSheet ? 'Google Sheets' : 'Google Docs'}</SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <div className="flex items-center gap-2">
          <StatusBadge status={badge.status} label={badge.label} />
        </div>

        {file.last_sync_error !== null ? (
          <Alert variant="destructive">
            <AlertTitle>Status sinkronisasi</AlertTitle>
            <AlertDescription>{file.last_sync_error}</AlertDescription>
          </Alert>
        ) : null}

        <Alert>
          <AlertTitle>Edit langsung lewat Artha AI</AlertTitle>
          <AlertDescription>
            Artha dapat membaca dan mengusulkan perubahan langsung ke file asli di Google Drive
            melalui persetujuan Anda di Chat AI. Unduhan diekspor sebagai {downloadExt}, sedangkan
            salinan internal untuk AI tetap disimpan dalam format ringan.
          </AlertDescription>
        </Alert>

        {!needsRelink && onEditWithAi !== undefined ? (
          <Button
            type="button"
            onClick={() => onEditWithAi(file)}
            className="min-h-11 w-full cursor-pointer sm:min-h-9"
          >
            <MessageSquareTextIcon data-icon="inline-start" />
            Edit dengan Artha AI
          </Button>
        ) : null}

        <DetailGrid>
          <DetailItem label="Layanan" value={isSheet ? 'Google Sheets' : 'Google Docs'} />
          <DetailItem
            label="Terakhir disinkronkan"
            value={
              file.last_synced_at !== null
                ? formatFileRelativeDate(file.last_synced_at)
                : 'Menunggu sinkronisasi'
            }
          />
        </DetailGrid>

        {(() => {
          const safeLink = getSafeSignedFileUrl(file.web_view_link);
          if (safeLink === null) {
            return null;
          }
          return (
            <div className="flex flex-col gap-1 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
              <span className="text-xs font-medium text-muted-foreground">Tautan asli</span>
              <a
                href={safeLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80 sm:min-h-0"
              >
                <span>Buka di Google</span>
                <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
              </a>
            </div>
          );
        })()}
      </div>

      <SheetFooter className="border-t border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {!needsRelink && onDownload !== undefined ? (
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={() => onDownload(file)}
              className="min-h-11 flex-1 cursor-pointer disabled:cursor-not-allowed sm:min-h-9 sm:flex-none"
            >
              {isDownloading ? (
                <Spinner className="size-3.5" />
              ) : (
                <DownloadIcon data-icon="inline-start" />
              )}
              Unduh {downloadExt}
            </Button>
          ) : null}
          {needsRelink ? (
            <Button
              type="button"
              variant="outline"
              onClick={onRelink}
              className="min-h-11 flex-1 cursor-pointer sm:min-h-9 sm:flex-none"
            >
              Pilih ulang
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={() => onSync(file)}
              className="min-h-11 flex-1 cursor-pointer disabled:cursor-not-allowed sm:min-h-9 sm:flex-none"
            >
              {isSyncing ? (
                <Spinner className="size-3.5" />
              ) : (
                <RefreshCwIcon data-icon="inline-start" />
              )}
              Sinkronkan
            </Button>
          )}
          <Button
            type="button"
            variant="destructive"
            disabled={isBusy}
            onClick={() => onRequestUnlink(file)}
            className="min-h-11 w-full cursor-pointer disabled:cursor-not-allowed sm:min-h-9 sm:w-auto"
          >
            <UnlinkIcon data-icon="inline-start" />
            Lepas tautan
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}
