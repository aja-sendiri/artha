import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  EyeIcon,
  ImageOffIcon,
  ImageUpIcon,
  RefreshCwIcon,
  XIcon,
  ZoomInIcon,
} from 'lucide-react';
import { FieldLabel } from '@/components/custom/field-label';
import { Button } from '@/components/ui/button';
import { BugScreenshotPreviewDialog } from '@/features/bug-report/components/bug-screenshot-preview-dialog';
import {
  BUG_SCREENSHOT_ACCEPT,
  BUG_SCREENSHOT_MAX_BYTES,
} from '@/features/bug-report/types/schema';
import { formatBugReportFileSize } from '@/features/bug-report/utils/bug-report-formatters';
import { cn } from '@/lib/utils';

export interface BugReportScreenshotFieldProps {
  readonly screenshot: File | null;
  readonly screenshotError: string | null;
  readonly disabled?: boolean | undefined;
  readonly onScreenshotChange: (file: File | null) => void;
  readonly onScreenshotRemove: () => void;
}

function hasDraggedFiles(dataTransfer: DataTransfer | null): boolean {
  if (dataTransfer === null) {
    return false;
  }
  return Array.from(dataTransfer.types).includes('Files');
}

export function BugReportScreenshotField({
  screenshot,
  screenshotError,
  disabled = false,
  onScreenshotChange,
  onScreenshotRemove,
}: BugReportScreenshotFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [failedPreviewKey, setFailedPreviewKey] = useState<string | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [preview, setPreview] = useState<{ readonly file: File; readonly url: string } | null>(
    null,
  );

  const screenshotKey =
    screenshot === null
      ? null
      : `${screenshot.name}:${screenshot.size}:${screenshot.lastModified}`;
  const failedPreview = screenshotKey !== null && failedPreviewKey === screenshotKey;
  const maxMb = Math.round(BUG_SCREENSHOT_MAX_BYTES / (1024 * 1024));
  const previewUrl =
    screenshot !== null && preview?.file === screenshot ? preview.url : null;

  useEffect(() => {
    if (
      screenshot === null ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      try {
        objectUrl = URL.createObjectURL(screenshot);
      } catch {
        return;
      }
      setPreview({ file: screenshot, url: objectUrl });
    });
    return () => {
      cancelled = true;
      if (
        objectUrl !== null &&
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [screenshot]);

  function openFilePicker(): void {
    if (disabled) {
      return;
    }
    fileInputRef.current?.click();
  }

  function handleDragEnter(event: DragEvent<HTMLElement>): void {
    if (disabled || !hasDraggedFiles(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLElement>): void {
    if (disabled || !hasDraggedFiles(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleDragLeave(event: DragEvent<HTMLElement>): void {
    if (!hasDraggedFiles(event.dataTransfer)) {
      return;
    }
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>): void {
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (!hasDraggedFiles(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    if (disabled) {
      return;
    }
    const file = event.dataTransfer.files[0] ?? null;
    if (file !== null) {
      onScreenshotChange(file);
    }
  }

  const describedBy =
    screenshotError !== null ? 'bug-report-screenshot-error' : 'bug-report-screenshot-hint';

  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor="bug-report-screenshot">Lampiran screenshot (opsional)</FieldLabel>
      <input
        id="bug-report-screenshot"
        ref={fileInputRef}
        type="file"
        accept={BUG_SCREENSHOT_ACCEPT}
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          onScreenshotChange(file);
          event.target.value = '';
        }}
        aria-invalid={screenshotError !== null}
        aria-describedby={describedBy}
        className="sr-only"
      />

      {screenshot === null ? (
        <button
          type="button"
          onClick={openFilePicker}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          disabled={disabled}
          aria-describedby={describedBy}
          className={cn(
            'flex min-h-28 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors motion-reduce:transition-none',
            'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
            'disabled:pointer-events-auto disabled:cursor-not-allowed disabled:opacity-60',
            isDragging
              ? 'border-primary bg-primary/5'
              : 'border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40',
            screenshotError !== null && !isDragging && 'border-destructive-border bg-destructive-soft',
          )}
        >
          <span className="flex size-10 items-center justify-center rounded-full border border-border bg-background text-primary">
            <ImageUpIcon className="size-5" aria-hidden="true" />
          </span>
          <span className="text-sm font-medium text-foreground">
            {isDragging ? 'Lepaskan gambar di sini' : 'Pilih gambar screenshot'}
          </span>
          <span className="text-xs text-muted-foreground">
            Klik untuk memilih, seret ke sini, atau tempel dengan Ctrl+V
          </span>
          <span className="text-xs text-muted-foreground">
            PNG, JPG, atau WebP, maks. {maxMb} MB
          </span>
        </button>
      ) : (
        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            'flex flex-col gap-3 rounded-xl border p-3 transition-colors motion-reduce:transition-none sm:flex-row sm:items-center',
            isDragging ? 'border-primary bg-primary/5' : 'border-border bg-muted/40',
          )}
        >
          <button
            type="button"
            onClick={() => setIsPreviewOpen(true)}
            aria-label={`Perbesar pratinjau ${screenshot.name}`}
            className="group relative h-20 w-28 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-border bg-background focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none sm:w-32"
          >
            {previewUrl !== null && !failedPreview ? (
              <>
                <img
                  src={previewUrl}
                  alt={`Pratinjau lampiran ${screenshot.name}`}
                  onError={() => setFailedPreviewKey(screenshotKey)}
                  className="h-full w-full object-cover"
                />
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 bottom-1.5 flex size-6 items-center justify-center rounded-full bg-background/90 text-foreground shadow-xs ring-1 ring-border transition-transform group-hover:scale-105 motion-reduce:transition-none"
                >
                  <ZoomInIcon className="size-3.5" />
                </span>
              </>
            ) : (
              <span className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-muted-foreground">
                <ImageOffIcon className="size-4 shrink-0" aria-hidden="true" />
                <span className="text-[11px] leading-tight">Pratinjau gagal</span>
              </span>
            )}
          </button>

          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{screenshot.name}</p>
              <p className="text-xs text-muted-foreground">
                {formatBugReportFileSize(screenshot.size)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsPreviewOpen(true)}
                className="min-h-11 cursor-pointer sm:min-h-9"
              >
                <EyeIcon className="size-3.5" aria-hidden="true" />
                Pratinjau
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={openFilePicker}
                className="min-h-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-9"
              >
                <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                Ganti
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => {
                  setIsPreviewOpen(false);
                  onScreenshotRemove();
                }}
                aria-label={`Hapus lampiran ${screenshot.name}`}
                className="min-h-11 cursor-pointer hover:bg-destructive-soft hover:text-destructive-soft-foreground disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-9"
              >
                <XIcon className="size-4" aria-hidden="true" />
                Hapus
              </Button>
            </div>
          </div>
        </div>
      )}

      {screenshotError !== null ? (
        <p
          id="bug-report-screenshot-error"
          role="alert"
          className="text-xs font-medium text-destructive"
        >
          {screenshotError}
        </p>
      ) : (
        <p id="bug-report-screenshot-hint" className="text-xs text-muted-foreground">
          Format PNG, JPG, atau WebP, maksimal {maxMb} MB. Lampiran ikut dilampirkan di email
          notifikasi ke tim developer.
        </p>
      )}

      {screenshot !== null ? (
        <BugScreenshotPreviewDialog
          open={isPreviewOpen}
          onOpenChange={setIsPreviewOpen}
          src={failedPreview ? null : previewUrl}
          fileName={screenshot.name}
          fileSizeBytes={screenshot.size}
        />
      ) : null}
    </div>
  );
}
