import {
  DownloadIcon,
  EllipsisVerticalIcon,
  RefreshCwIcon,
  Trash2Icon,
  UnlinkIcon,
} from 'lucide-react';
import googleDocsIcon from '@/assets/integrations/google-docs.svg';
import googleSheetsIcon from '@/assets/integrations/google-sheets.svg';
import { ListItemCard } from '@/components/custom/list-item-card';
import { StatusBadge } from '@/components/custom/status-badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import type { ContextFileResource } from '@/features/chat/types/schema';
import { formatFileSize } from '@/features/chat/utils/chat-commands';
import type { GoogleDriveFileResource } from '@/features/files/api/googleWorkspaceFiles';
import { FileSourceIcon } from '@/features/files/components/file-source-icon';
import {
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
} from '@/features/files/utils/unified-files';

export interface FileRowMobileProps {
  readonly file: ContextFileResource;
  readonly isBusy: boolean;
  readonly onSelect: (file: ContextFileResource) => void;
  readonly onDownload: (file: ContextFileResource) => void;
  readonly onRequestDelete: (file: ContextFileResource) => void;
}

export function FileRowMobile({
  file,
  isBusy,
  onSelect,
  onDownload,
  onRequestDelete,
}: FileRowMobileProps) {
  const statusConfig = getFileStatusBadgeConfig(file.ai_status);

  return (
    <ListItemCard className="flex min-w-0 items-center gap-3 py-3 pr-1 pl-4">
      <FileSourceIcon sourceType={file.source_type} />

      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <button
          type="button"
          onClick={() => onSelect(file)}
          className="line-clamp-2 cursor-pointer text-left text-sm font-medium break-all text-foreground outline-none transition-colors duration-150 group-hover:text-primary after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset motion-reduce:transition-none"
        >
          {file.file_name}
        </button>
        <p className="text-xs text-muted-foreground tabular-nums">
          {formatFileSize(file.file_size) || '-'} · {formatFileRelativeDate(file.created_at)}
        </p>
        <StatusBadge status={statusConfig.status} label={statusConfig.label} />
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={isBusy}
            aria-label={`Aksi untuk ${file.file_name}`}
            className="relative z-10 size-11 shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {isBusy ? <Spinner className="size-4" /> : <EllipsisVerticalIcon className="size-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={!isFileDownloadable(file)}
            onSelect={() => onDownload(file)}
            className="min-h-11"
          >
            <DownloadIcon />
            Unduh
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => onRequestDelete(file)}
            className="min-h-11"
          >
            <Trash2Icon />
            Hapus
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </ListItemCard>
  );
}

export interface DriveFileRowMobileProps {
  readonly file: GoogleDriveFileResource;
  readonly snapshot: ContextFileResource | null;
  readonly isDownloading: boolean;
  readonly isSyncing: boolean;
  readonly isBusy: boolean;
  readonly onSelect: (file: GoogleDriveFileResource) => void;
  readonly onDownload: (file: GoogleDriveFileResource) => void;
  readonly onSync: (file: GoogleDriveFileResource) => void;
  readonly onRequestUnlink: (file: GoogleDriveFileResource) => void;
}

export function DriveFileRowMobile({
  file,
  snapshot,
  isDownloading,
  isSyncing,
  isBusy,
  onSelect,
  onDownload,
  onSync,
  onRequestUnlink,
}: DriveFileRowMobileProps) {
  const badge = GOOGLE_DRIVE_SYNC_BADGE[file.sync_status];
  const isSheet = isGoogleSheetFile(file);
  const downloadExt = getGoogleDriveDownloadExtension(file);
  const canDownload =
    file.sync_status !== 'access_revoked' && file.sync_status !== 'not_found';
  const sizeLabel = snapshot !== null ? formatFileSize(snapshot.file_size) : '';

  return (
    <ListItemCard className="flex min-w-0 items-center gap-3 py-3 pr-1 pl-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card p-2 shadow-2xs">
        <img
          src={isSheet ? googleSheetsIcon : googleDocsIcon}
          alt=""
          aria-hidden="true"
          className="size-6 object-contain"
        />
      </span>

      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <button
          type="button"
          onClick={() => onSelect(file)}
          className="line-clamp-2 cursor-pointer text-left text-sm font-medium break-all text-foreground outline-none transition-colors duration-150 group-hover:text-primary after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset motion-reduce:transition-none"
        >
          {file.file_name}
        </button>
        <p className="text-xs text-muted-foreground tabular-nums">
          {getGoogleDriveTypeLabel(file)}
          {sizeLabel !== '' ? ` · ${sizeLabel}` : ''} ·{' '}
          {formatFileRelativeDate(getGoogleDriveDisplayDate(file))}
        </p>
        <StatusBadge status={badge.status} label={badge.label} />
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={isBusy}
            aria-label={`Aksi untuk ${file.file_name}`}
            className="relative z-10 size-11 shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {isBusy ? <Spinner className="size-4" /> : <EllipsisVerticalIcon className="size-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={!canDownload || isBusy || isDownloading}
            onSelect={() => onDownload(file)}
            className="min-h-11"
          >
            <DownloadIcon />
            Unduh ({downloadExt})
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isBusy || isSyncing}
            onSelect={() => onSync(file)}
            className="min-h-11"
          >
            <RefreshCwIcon />
            Sinkronkan
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => onRequestUnlink(file)}
            className="min-h-11"
          >
            <UnlinkIcon />
            Lepas tautan
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </ListItemCard>
  );
}
