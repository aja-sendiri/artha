import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { BugIcon, CheckCircle2Icon, InfoIcon } from 'lucide-react';
import { FieldLabel } from '@/components/custom/field-label';
import { RichTextMessageField } from '@/components/custom/rich-text-message-field';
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
import { BugReportScreenshotField } from '@/features/bug-report/components/bug-report-screenshot-field';
import type { UseBugReportFormParams } from '@/features/bug-report/hooks/useBugReportForm';
import { useBugReportForm } from '@/features/bug-report/hooks/useBugReportForm';
import {
  BUG_CATEGORY_OPTIONS,
  BUG_PAGE_OPTIONS,
} from '@/features/bug-report/types/schema';
import { extractClipboardImageFile } from '@/features/bug-report/utils/bug-report-formatters';

export type BugReportFormProps = UseBugReportFormParams;

export function BugReportForm(params: BugReportFormProps) {
  const form = useBugReportForm(params);
  const successAlertRef = useRef<HTMLDivElement | null>(null);
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const isFormDisabled = form.isSaving || params.isRefreshing;

  useEffect(() => {
    if (form.lastCreated === null) {
      return;
    }
    successAlertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    successAlertRef.current?.focus({ preventScroll: true });
  }, [form.lastCreated]);

  function handleFormPaste(event: ClipboardEvent<HTMLFormElement>): void {
    if (isFormDisabled) {
      return;
    }
    const imageFile = extractClipboardImageFile(event.clipboardData);
    if (imageFile === null) {
      return;
    }
    event.preventDefault();
    form.handleScreenshotChange(imageFile);
  }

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
          onPaste={handleFormPaste}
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
              className="border-destructive-border bg-destructive-soft px-3 py-2 text-destructive-soft-foreground *:data-[slot=alert-description]:text-destructive-soft-foreground"
            >
              <AlertDescription className="text-sm text-destructive-soft-foreground">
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
                className="text-xs font-medium text-destructive"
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
            <RichTextMessageField
              id="bug-report-description"
              label="Deskripsi bug"
              valueHtml={form.descriptionHtml}
              valueText={form.description}
              onChange={form.handleDescriptionRichChange}
              placeholder="Ceritakan langkah yang Anda lakukan, apa yang diharapkan, dan apa yang terjadi."
              maxLength={form.descriptionMaxLength}
              disabled={form.isSaving || params.isRefreshing}
              invalid={form.descriptionError !== null}
              describedBy={
                form.descriptionError !== null ? 'bug-report-description-error' : undefined
              }
              required
            />
            {form.descriptionError !== null ? (
              <p
                id="bug-report-description-error"
                role="alert"
                className="text-xs font-medium text-destructive"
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
            <FieldLabel htmlFor="bug-report-category" required>
              Kategori bug
            </FieldLabel>
            <Select
              value={form.category}
              onOpenChange={(open) => {
                setIsCategoryMenuOpen(open);
                if (!open) {
                  form.handleCategoryBlur();
                }
              }}
              onValueChange={(value) => {
                const matched = BUG_CATEGORY_OPTIONS.find((option) => option.value === value);
                if (matched !== undefined) {
                  form.handleCategoryChange(matched.value);
                }
              }}
            >
              <SelectTrigger
                id="bug-report-category"
                onBlur={() => {
                  if (!isCategoryMenuOpen) {
                    form.handleCategoryBlur();
                  }
                }}
                aria-invalid={form.categoryError !== null}
                aria-describedby={
                  form.categoryError !== null
                    ? 'bug-report-category-error'
                    : 'bug-report-category-hint'
                }
                className="min-h-11 w-full sm:min-h-9"
              >
                <SelectValue placeholder="Pilih kategori bug" />
              </SelectTrigger>
              <SelectContent
                position="popper"
                sideOffset={4}
                className="max-h-60 w-(--radix-select-trigger-width)"
              >
                {BUG_CATEGORY_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.categoryError !== null ? (
              <p
                id="bug-report-category-error"
                role="alert"
                className="text-xs font-medium text-destructive"
              >
                {form.categoryError}
              </p>
            ) : (
              <p id="bug-report-category-hint" className="text-xs text-muted-foreground">
                Wajib dipilih sebelum mengirim laporan.
              </p>
            )}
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
              <SelectContent
                position="popper"
                sideOffset={4}
                className="max-h-60 w-(--radix-select-trigger-width)"
              >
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

          <BugReportScreenshotField
            screenshot={form.screenshot}
            screenshotError={form.screenshotError}
            disabled={isFormDisabled}
            onScreenshotChange={form.handleScreenshotChange}
            onScreenshotRemove={form.handleScreenshotRemove}
          />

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
              disabled={
                params.activeWorkspaceId === null ||
                form.category === '' ||
                isFormDisabled
              }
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
