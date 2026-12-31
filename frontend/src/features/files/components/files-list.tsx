import { DownloadIcon, RefreshCwIcon, Trash2Icon, UnlinkIcon } from 'lucide-react';
import googleDocsIcon from '@/assets/integrations/google-docs.svg';
import googleSheetsIcon from '@/assets/integrations/google-sheets.svg';
import { ListStack } from '@/components/custom/list-item-card';
import { StatusBadge } from '@/components/custom/status-badge';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { ContextFileResource } from '@/features/chat/types/schema';
import {
  formatFileSize,
  formatFriendlyFileType,
} from '@/features/chat/utils/chat-commands';
import type { GoogleDriveFileResource } from '@/features/files/api/googleWorkspaceFiles';
import {
  DriveFileRowMobile,
  FileRowMobile,
} from '@/features/files/components/file-row-mobile';
import { FileSourceIcon } from '@/features/files/components/file-source-icon';
import {
  formatFileFullDateTime,
  formatFileRelativeDate,
  getFileStatusBadgeConfig,
  isFileDownloadable,
} from '@/features/files/utils/files-formatters';
import {
  GOOGLE_DRIVE_SYNC_BADGE,
  getGoogleDriveDisplayDate,
  getGoogleDriveDownloadExtension,
  getGoogleDriveTypeLabel,
  isGoogleSheetFile,
  type UnifiedFileRow,
} from '@/features/files/utils/unified-files';

export interface FilesListProps {
  readonly items: readonly UnifiedFileRow[];
  readonly downloadingId: string | null;
  readonly deletingId: string | null;
  readonly downloadingDriveId?: string | null;
  readonly syncingDriveId?: string | null;
  readonly unlinkingDriveId?: string | null;
  readonly onSelect: (file: ContextFileResource) => void;
  readonly onDownload: (file: ContextFileResource) => void;
  readonly onRequestDelete: (file: ContextFileResource) => void;
  readonly onSelectDrive?: (file: GoogleDriveFileResource) => void;
  readonly onDownloadDrive?: (file: GoogleDriveFileResource) => void;
  readonly onSyncDrive?: (file: GoogleDriveFileResource) => void;
  readonly onRequestUnlinkDrive?: (file: GoogleDriveFileResource) => void;
}

export function FilesList({
  items,
  downloadingId,
  deletingId,
  downloadingDriveId = null,
  syncingDriveId = null,
  unlinkingDriveId = null,
  onSelect,
  onDownload,
  onRequestDelete,
  onSelectDrive,
  onDownloadDrive,
  onSyncDrive,
  onRequestUnlinkDrive,
}: FilesListProps) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border border-border bg-card lg:block">
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
              <th className="px-4 py-3 font-medium">Nama file</th>
              <th className="w-44 px-4 py-3 font-medium">Status</th>
              <th className="w-36 px-4 py-3 font-medium">Diperbarui</th>
              <th className="w-36 px-4 py-3">
                <span className="sr-only">Aksi</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((row) => {
              if (row.kind === 'drive') {
                const file = row.file;
                const badge = GOOGLE_DRIVE_SYNC_BADGE[file.sync_status];
                const isSheet = isGoogleSheetFile(file);
                const downloadExt = getGoogleDriveDownloadExtension(file);
                const canDownload =
                  file.sync_status !== 'access_revoked' && file.sync_status !== 'not_found';
                const isDownloading = downloadingDriveId === file.id;
                const isSyncing = syncingDriveId === file.id;
                const isUnlinking = unlinkingDriveId === file.id;
                const isBusy = isDownloading || isSyncing || isUnlinking;
                const displayDate = getGoogleDriveDisplayDate(file);
                const sizeLabel = row.snapshot !== null ? formatFileSize(row.snapshot.file_size) : '';

                return (
                  <tr
                    key={`drive:${file.id}`}
                    className="group transition-colors duration-150 motion-reduce:transition-none"
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectDrive?.(file)}
                        className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card p-2 shadow-2xs">
                          <img
                            src={isSheet ? googleSheetsIcon : googleDocsIcon}
                            alt=""
                            aria-hidden="true"
                            className="size-6 object-contain"
                          />
                        </span>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span
                            title={file.file_name}
                            className="truncate font-medium text-foreground transition-colors duration-150 group-hover:text-primary motion-reduce:transition-none"
                          >
                            {file.file_name}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {getGoogleDriveTypeLabel(file)}
                            {sizeLabel !== '' ? ` · ${sizeLabel}` : ''}
                          </span>
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={badge.status} label={badge.label} />
                    </td>
                    <td
                      title={formatFileFullDateTime(displayDate) || undefined}
                      className="px-4 py-3 text-muted-foreground tabular-nums"
                    >
                      {formatFileRelativeDate(displayDate)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={!canDownload || isBusy}
                          title={canDownload ? `Unduh (${downloadExt})` : 'Perlu pilih ulang akses file'}
                          aria-label={`Unduh ${file.file_name} sebagai ${downloadExt}`}
                          onClick={() => onDownloadDrive?.(file)}
                          className="size-9 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed"
                        >
                          {isDownloading ? <Spinner className="size-4" /> : <DownloadIcon />}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={isBusy}
                          title="Sinkronkan"
                          aria-label={`Sinkronkan ${file.file_name}`}
                          onClick={() => onSyncDrive?.(file)}
                          className="size-9 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed"
                        >
                          {isSyncing ? <Spinner className="size-4" /> : <RefreshCwIcon />}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={isBusy}
                          title="Lepas tautan"
                          aria-label={`Lepas tautan ${file.file_name}`}
                          onClick={() => onRequestUnlinkDrive?.(file)}
                          className="size-9 cursor-pointer text-destructive hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-auto disabled:cursor-not-allowed"
                        >
                          {isUnlinking ? <Spinner className="size-4" /> : <UnlinkIcon />}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              }

              const file = row.file;
              const statusConfig = getFileStatusBadgeConfig(file.ai_status);
              const canDownload = isFileDownloadable(file);
              const isDownloading = downloadingId === file.id;
              const isDeleting = deletingId === file.id;
              const isBusy = isDownloading || isDeleting;

              return (
                <tr
                  key={`context:${file.id}`}
                  className="group transition-colors duration-150 motion-reduce:transition-none"
                >
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onSelect(file)}
                      className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <FileSourceIcon sourceType={file.source_type} />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span
                          title={file.file_name}
                          className="truncate font-medium text-foreground transition-colors duration-150 group-hover:text-primary motion-reduce:transition-none"
                        >
                          {file.file_name}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatFriendlyFileType(file.file_name, file.mime_type)} ·{' '}
                          {formatFileSize(file.file_size) || '-'}
                        </span>
                      </div>
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={statusConfig.status} label={statusConfig.label} />
                  </td>
                  <td
                    title={formatFileFullDateTime(file.created_at) || undefined}
                    className="px-4 py-3 text-muted-foreground tabular-nums"
                  >
                    {formatFileRelativeDate(file.created_at)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={!canDownload || isBusy}
                        title={canDownload ? 'Unduh' : 'File ini tidak bisa diunduh'}
                        aria-label={`Unduh ${file.file_name}`}
                        onClick={() => onDownload(file)}
                        className="size-9 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed"
                      >
                        {isDownloading ? <Spinner className="size-4" /> : <DownloadIcon />}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={isBusy}
                        title="Hapus"
                        aria-label={`Hapus ${file.file_name}`}
                        onClick={() => onRequestDelete(file)}
                        className="size-9 cursor-pointer text-destructive hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-auto disabled:cursor-not-allowed"
                      >
                        {isDeleting ? <Spinner className="size-4" /> : <Trash2Icon />}
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ListStack className="lg:hidden">
        {items.map((row) =>
          row.kind === 'drive' ? (
            <DriveFileRowMobile
              key={`drive:${row.file.id}`}
              file={row.file}
              snapshot={row.snapshot}
              isDownloading={downloadingDriveId === row.file.id}
              isSyncing={syncingDriveId === row.file.id}
              isBusy={
                downloadingDriveId === row.file.id ||
                syncingDriveId === row.file.id ||
                unlinkingDriveId === row.file.id
              }
              onSelect={(file) => onSelectDrive?.(file)}
              onDownload={(file) => onDownloadDrive?.(file)}
              onSync={(file) => onSyncDrive?.(file)}
              onRequestUnlink={(file) => onRequestUnlinkDrive?.(file)}
            />
          ) : (
            <FileRowMobile
              key={`context:${row.file.id}`}
              file={row.file}
              isBusy={downloadingId === row.file.id || deletingId === row.file.id}
              onSelect={onSelect}
              onDownload={onDownload}
              onRequestDelete={onRequestDelete}
            />
          ),
        )}
      </ListStack>
    </>
  );
}
