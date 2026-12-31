import { useEffect, useMemo, useRef, useState } from 'react';
import { BugIcon, CheckCircle2Icon, ImageUpIcon, InfoIcon, XIcon } from 'lucide-react';
import { FieldLabel } from '@/components/custom/field-label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { UseBugReportFormParams } from '@/features/bug-report/hooks/useBugReportForm';
import { useBugReportForm } from '@/features/bug-report/hooks/useBugReportForm';
import {
  BUG_CATEGORY_OPTIONS,
  BUG_PAGE_OPTIONS,
  BUG_SCREENSHOT_ACCEPT,
  BUG_SCREENSHOT_MAX_BYTES,
} from '@/features/bug-report/types/schema';

export type BugReportFormProps = UseBugReportFormParams;

export function BugReportForm(params: BugReportFormProps) {
  const form = useBugReportForm(params);
  const successAlertRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [failedPreviewName, setFailedPreviewName] = useState<string | null>(null);

  const failedPreview = form.screenshot !== null && failedPreviewName === form.screenshot.name;
  const previewUrl = useMemo(() => {
    if (form.screenshot === null) {
      return null;
    }
    try {
      return typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(form.screenshot)
        : null;
    } catch {
      return null;
    }
  }, [form.screenshot]);

  useEffect(() => {
    if (previewUrl === null) {
      return;
    }
    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (form.lastCreated === null) {
      return;
    }
    successAlertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    successAlertRef.current?.focus({ preventScroll: true });
  }, [form.lastCreated]);

  return (
    <Card className="rounded-xl border-border bg-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-heading text-base">
          <BugIcon className="size-4 text-primary" aria-hidden="true" />
          Formulir laporan bug
        </CardTitle>
        <CardDescription>
          Jelaskan kendala yang Anda alami. Laporan akan dikirim otomatis ke tim Artha tanpa
          perlu akun GitHub.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => void form.handleSubmit(event)}
          noValidate
          className="flex flex-col gap-4"
        >
          {form.lastCreated !== null ? (
            <div ref={successAlertRef} tabIndex={-1} className="rounded-lg outline-none">
              <Alert className="border-primary/30 bg-primary/5">
                <CheckCircle2Icon className="size-4" aria-hidden="true" />
                <AlertDescription className="text-sm text-foreground">
                  Laporan <strong>{form.lastCreated.code}</strong> berhasil dikirim. Statusnya akan
                  diperbarui di daftar laporan di bawah.
                </AlertDescription>
              </Alert>
            </div>
          ) : null}

          {form.serverError !== null ? (
            <Alert
              variant="destructive"
              className="border-destructive/30 bg-destructive/10 px-3 py-2"
            >
              <AlertDescription className="text-sm text-red-800 dark:text-red-200">
                {form.serverError}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="bug-report-title" required>
                Judul bug
              </FieldLabel>
              <span className="text-xs text-muted-foreground">
                {form.title.length}/{form.titleMaxLength}
              </span>
            </div>
            <Input
              id="bug-report-title"
              value={form.title}
              maxLength={form.titleMaxLength}
              placeholder="Contoh: Tombol simpan persetujuan tidak merespons"
              onChange={(event) => form.handleTitleChange(event.target.value)}
              onBlur={form.handleTitleBlur}
              aria-invalid={form.titleError !== null}
              aria-describedby={form.titleError !== null ? 'bug-report-title-error' : undefined}
              className="min-h-11 sm:min-h-9"
              required
            />
            {form.titleError !== null ? (
              <p
                id="bug-report-title-error"
                role="alert"
                className="text-xs font-medium text-red-800 dark:text-red-200"
              >
                {form.titleError}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Tuliskan ringkasan singkat masalah yang Anda alami.
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="bug-report-description" required>
                Deskripsi bug
              </FieldLabel>
              <span className="text-xs text-muted-foreground">
                {form.description.length}/{form.descriptionMaxLength}
              </span>
            </div>
            <Textarea
              id="bug-report-description"
              value={form.description}
              maxLength={form.descriptionMaxLength}
              rows={6}
              placeholder="Ceritakan langkah yang Anda lakukan, apa yang diharapkan, dan apa yang terjadi."
              onChange={(event) => form.handleDescriptionChange(event.target.value)}
              onBlur={form.handleDescriptionBlur}
              aria-invalid={form.descriptionError !== null}
              aria-describedby={
                form.descriptionError !== null ? 'bug-report-description-error' : undefined
              }
              className="min-h-28"
              required
            />
            {form.descriptionError !== null ? (
              <p
                id="bug-report-description-error"
                role="alert"
                className="text-xs font-medium text-red-800 dark:text-red-200"
              >
                {form.descriptionError}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Minimal 10 karakter. Semakin detail, semakin cepat tim Artha menelusuri kendala.
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <FieldLabel htmlFor="bug-report-category">Kategori bug</FieldLabel>
            <Select
              value={form.category}
              onValueChange={(value) => {
                const matched = BUG_CATEGORY_OPTIONS.find((option) => option.value === value);
                if (matched !== undefined) {
                  form.handleCategoryChange(matched.value);
                }
              }}
            >
              <SelectTrigger id="bug-report-category" className="min-h-11 w-full sm:min-h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BUG_CATEGORY_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Pilih area yang paling dekat dengan kendala yang Anda alami.
            </p>
          </div>

          <div className="grid gap-1.5">
            <FieldLabel htmlFor="bug-report-page">Halaman tempat error terjadi</FieldLabel>
            <Select
              value={form.selectedPage}
              onValueChange={(value) => form.handleSelectedPageChange(value)}
            >
              <SelectTrigger id="bug-report-page" className="min-h-11 w-full sm:min-h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BUG_PAGE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.selectedPage === 'custom' ? (
              <Input
                id="bug-report-custom-page"
                value={form.customPage}
                maxLength={500}
                placeholder="Contoh: /approvals atau https://artha.app/..."
                onChange={(event) => form.handleCustomPageChange(event.target.value)}
                aria-label="Path atau URL halaman tempat error terjadi"
                className="mt-1 min-h-11 sm:min-h-9"
              />
            ) : null}
            <p className="text-xs text-muted-foreground">
              Bantu tim developer mengetahui di halaman mana kendala ini muncul.
            </p>
          </div>

          <div className="grid gap-1.5">
            <FieldLabel htmlFor="bug-report-screenshot">Lampiran screenshot (opsional)</FieldLabel>
            <input
              id="bug-report-screenshot"
              ref={fileInputRef}
              type="file"
              accept={BUG_SCREENSHOT_ACCEPT}
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                form.handleScreenshotChange(file);
                event.target.value = '';
              }}
              aria-invalid={form.screenshotError !== null}
              aria-describedby={
                form.screenshotError !== null ? 'bug-report-screenshot-error' : 'bug-report-screenshot-hint'
              }
              className="sr-only"
            />
            {form.screenshot === null ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-11 w-full cursor-pointer sm:w-auto sm:min-h-9"
              >
                <ImageUpIcon className="size-4" aria-hidden="true" />
                Pilih gambar screenshot
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/40 p-2">
                {previewUrl !== null && !failedPreview ? (
                  <img
                    src={previewUrl}
                    alt={`Pratinjau lampiran ${form.screenshot.name}`}
                    onError={() => setFailedPreviewName(form.screenshot?.name ?? null)}
                    className="size-16 rounded-md border border-border object-cover"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {form.screenshot.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {(form.screenshot.size / 1024).toFixed(0)} KB
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={form.handleScreenshotRemove}
                  aria-label={`Hapus lampiran ${form.screenshot.name}`}
                  className="min-h-11 cursor-pointer sm:min-h-9"
                >
                  <XIcon className="size-4" aria-hidden="true" />
                  Hapus
                </Button>
              </div>
            )}
            {form.screenshotError !== null ? (
              <p
                id="bug-report-screenshot-error"
                role="alert"
                className="text-xs font-medium text-red-800 dark:text-red-200"
              >
                {form.screenshotError}
              </p>
            ) : (
              <p id="bug-report-screenshot-hint" className="text-xs text-muted-foreground">
                Format PNG, JPG, atau WebP, maksimal {Math.round(BUG_SCREENSHOT_MAX_BYTES / (1024 * 1024))} MB.
                Lampiran ikut dilampirkan di email notifikasi ke tim developer.
              </p>
            )}
          </div>

          <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Laporan akan dikirim sebagai issue publik di repositori GitHub Artha. Jangan
              cantumkan kata sandi, token, atau data pribadi sensitif.
            </span>
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="submit"
              disabled={params.activeWorkspaceId === null || form.isSaving || params.isRefreshing}
              className="min-h-11 w-full cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed sm:w-auto sm:min-h-9"
            >
              {form.isSaving ? 'Mengirim laporan...' : 'Kirim laporan bug'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
