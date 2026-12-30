import { DownloadIcon, Trash2Icon } from 'lucide-react';
import { StatusBadge } from '@/components/custom/status-badge';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { ContextFileResource } from '@/features/chat/types/schema';
import {
  formatFileSize,
  formatFriendlyFileType,
} from '@/features/chat/utils/chat-commands';
import { FileRowMobile } from '@/features/files/components/file-row-mobile';
import { FileSourceIcon } from '@/features/files/components/file-source-icon';
import {
  formatFileFullDateTime,
  formatFileRelativeDate,
  getFileStatusBadgeConfig,
  isFileDownloadable,
} from '@/features/files/utils/files-formatters';

export interface FilesListProps {
  readonly items: readonly ContextFileResource[];
  readonly downloadingId: string | null;
  readonly deletingId: string | null;
  readonly onSelect: (file: ContextFileResource) => void;
  readonly onDownload: (file: ContextFileResource) => void;
  readonly onRequestDelete: (file: ContextFileResource) => void;
}

export function FilesList({
  items,
  downloadingId,
  deletingId,
  onSelect,
  onDownload,
  onRequestDelete,
}: FilesListProps) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border border-border bg-card lg:block">
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
              <th className="px-4 py-3 font-medium">Nama file</th>
              <th className="w-44 px-4 py-3 font-medium">Status</th>
              <th className="w-36 px-4 py-3 font-medium">Diunggah</th>
              <th className="w-28 px-4 py-3">
                <span className="sr-only">Aksi</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((file) => {
              const statusConfig = getFileStatusBadgeConfig(file.ai_status);
              const canDownload = isFileDownloadable(file);
              const isDownloading = downloadingId === file.id;
              const isDeleting = deletingId === file.id;
              const isBusy = isDownloading || isDeleting;

              return (
                <tr
                  key={file.id}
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

      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card lg:hidden">
        {items.map((file) => (
          <FileRowMobile
            key={file.id}
            file={file}
            isBusy={downloadingId === file.id || deletingId === file.id}
            onSelect={onSelect}
            onDownload={onDownload}
            onRequestDelete={onRequestDelete}
          />
        ))}
      </div>
    </>
  );
}
