import { useEffect, useRef } from 'react';
import { BugIcon, CheckCircle2Icon, InfoIcon } from 'lucide-react';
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
import { BUG_CATEGORY_OPTIONS } from '@/features/bug-report/types/schema';

export type BugReportFormProps = UseBugReportFormParams;

export function BugReportForm(params: BugReportFormProps) {
  const form = useBugReportForm(params);
  const successAlertRef = useRef<HTMLDivElement | null>(null);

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
