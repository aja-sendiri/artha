import { useState } from 'react';
import { DownloadIcon, ImageOffIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatBugReportFileSize } from '@/features/bug-report/utils/bug-report-formatters';

export interface BugScreenshotPreviewDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly src: string | null;
  readonly fileName: string;
  readonly fileSizeBytes?: number | undefined;
  readonly downloadUrl?: string | null | undefined;
}

export function BugScreenshotPreviewDialog({
  open,
  onOpenChange,
  src,
  fileName,
  fileSizeBytes,
  downloadUrl,
}: BugScreenshotPreviewDialogProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasImageError = src === null || failedSrc === src;
  const formattedSize =
    fileSizeBytes !== undefined ? formatBugReportFileSize(fileSizeBytes) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl gap-3 p-4 sm:p-5">
        <DialogHeader className="min-w-0 pr-8">
          <DialogTitle className="break-words text-base">{fileName}</DialogTitle>
          <DialogDescription>
            {formattedSize !== null
              ? `Pratinjau lampiran screenshot (${formattedSize}).`
              : 'Pratinjau lampiran screenshot.'}
          </DialogDescription>
        </DialogHeader>

        {hasImageError ? (
          <div
            role="status"
            className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center text-muted-foreground"
          >
            <ImageOffIcon className="size-8 shrink-0" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">
              Pratinjau gambar tidak dapat dimuat.
            </p>
            <p className="text-xs text-muted-foreground">
              {downloadUrl !== undefined && downloadUrl !== null
                ? 'Tautan gambar mungkin sudah kedaluwarsa atau berkas tidak dapat dirender. Anda tetap dapat mencoba mengunduhnya.'
                : 'Berkas gambar tidak dapat dirender di browser ini. Coba ganti dengan file PNG, JPG, atau WebP lain.'}
            </p>
          </div>
        ) : (
          <div className="flex items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/30 p-2">
            <img
              src={src}
              alt={`Pratinjau penuh ${fileName}`}
              onError={() => setFailedSrc(src)}
              className="max-h-[75dvh] w-full rounded-md object-contain"
            />
          </div>
        )}

        <DialogFooter>
          {downloadUrl !== undefined && downloadUrl !== null ? (
            <Button
              asChild
              variant="outline"
              className="min-h-11 cursor-pointer sm:min-h-9"
            >
              <a
                href={downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                download={fileName}
              >
                <DownloadIcon className="size-4" aria-hidden="true" />
                Unduh gambar
              </a>
            </Button>
          ) : null}
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="min-h-11 cursor-pointer sm:min-h-9"
          >
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
