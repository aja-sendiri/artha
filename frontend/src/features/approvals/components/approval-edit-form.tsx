import { useState, type ComponentProps, type FormEvent } from 'react';
import { AlertCircleIcon, Loader2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { FieldLabel } from '@/components/custom/field-label';
import { RichTextMessageField } from '@/components/custom/rich-text-message-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SheetFooter } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { editApproval } from '@/features/approvals/api/editApproval';
import type { ActionDraft } from '@/features/approvals/types/schema';
import {
  buildApprovalEditBody,
  getApprovalEditFields,
  removeApprovalEditItem,
  toApprovalEditForm,
  updateApprovalEditItem,
  type ApprovalEditForm as FormState,
} from '@/features/approvals/utils/approval-edit';
import { formatRupiahId } from '@/features/approvals/utils/approval-formatters';
import { ApiError } from '@/lib/api-client';
import { ApprovalEditItemFields } from '@/features/approvals/components/approval-edit-item-fields';

export interface ApprovalEditFormProps {
  readonly draft: ActionDraft;
  readonly workspaceId: string | null;
  readonly onCancel: () => void;
  readonly onSaved: (draft: ActionDraft) => void;
}

interface TextFieldProps extends ComponentProps<'input'> {
  readonly id: string;
  readonly label: string;
}

function TextField({ id, label, ...props }: TextFieldProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FieldLabel htmlFor={id} required={props.required}>
        {label}
      </FieldLabel>
      <Input id={id} className="h-11 sm:h-9" {...props} />
    </div>
  );
}

interface TextAreaFieldProps extends ComponentProps<'textarea'> {
  readonly id: string;
  readonly label: string;
}

function TextAreaField({ id, label, ...props }: TextAreaFieldProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FieldLabel htmlFor={id} required={props.required}>
        {label}
      </FieldLabel>
      <Textarea id={id} {...props} />
    </div>
  );
}

export function ApprovalEditForm({
  draft: initialDraft,
  workspaceId,
  onCancel,
  onSaved,
}: ApprovalEditFormProps) {
  const [draft] = useState(initialDraft);
  const [form, setForm] = useState(() => toApprovalEditForm(initialDraft));
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fields = getApprovalEditFields(draft);

  function setField(patch: Partial<FormState>): void {
    setForm((current) => ({ ...current, ...patch }));
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (isSaving) {
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const updated = await editApproval(
        draft.id,
        buildApprovalEditBody(draft, form),
        workspaceId,
      );
      toast.success('Perubahan draf disimpan', { description: updated.title });
      onSaved(updated);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiError && error.message.trim() !== ''
          ? error.message
          : 'Gagal menyimpan perubahan. Silakan coba lagi.',
      );
      setIsSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      aria-label="Edit draf"
      className="flex min-h-0 flex-1 flex-col"
    >
      <fieldset disabled={isSaving} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <TextField
          id="edit-title"
          label="Judul"
          value={form.title}
          onChange={(event) => setField({ title: event.target.value })}
          maxLength={200}
          required
        />
        {fields.isMessage && (
          <RichTextMessageField
            id="edit-message"
            label="Isi pesan"
            valueHtml={form.messageHtml}
            valueText={form.message}
            onChange={({ text, html }) => setField({ message: text, messageHtml: html })}
            maxLength={10_000}
            disabled={isSaving}
            required
          />
        )}
        {form.items.length > 0 && (
          <ApprovalEditItemFields
            items={form.items}
            isStock={fields.isStock}
            onChange={(index, patch) =>
              setForm((current) => updateApprovalEditItem(current, index, patch))
            }
            onRemove={(index) => setForm((current) => removeApprovalEditItem(current, index))}
          />
        )}
        {fields.hasTotal && (
          <>
            <div className="flex flex-col gap-1.5">
              <TextField
                id="edit-total"
                label="Total (Rp)"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={form.total}
                onChange={(event) => setField({ total: event.target.value })}
                aria-describedby="edit-total-hint"
              />
              <p id="edit-total-hint" className="text-xs text-muted-foreground tabular-nums">
                {form.total !== '' && `${formatRupiahId(Number(form.total))}. `}
                {form.items.length > 0 && 'Total mengikuti perubahan jumlah dan harga.'}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextField
                id="edit-reference"
                label="No. referensi"
                value={form.referenceNo}
                onChange={(event) => setField({ referenceNo: event.target.value })}
                maxLength={200}
              />
              <TextField
                id="edit-due-date"
                label="Jatuh tempo"
                value={form.dueDate}
                onChange={(event) => setField({ dueDate: event.target.value })}
                maxLength={100}
              />
            </div>
          </>
        )}
        {fields.hasEmailSubject && (
          <TextField
            id="edit-email-subject"
            label="Subjek email"
            value={form.emailSubject}
            placeholder={fields.isMessage ? form.title : undefined}
            onChange={(event) => setField({ emailSubject: event.target.value })}
            maxLength={200}
          />
        )}
        {fields.hasEmailBody && (
          <RichTextMessageField
            id="edit-email-body"
            label="Isi email"
            valueHtml={form.emailBodyHtml}
            valueText={form.emailBody}
            onChange={({ text, html }) => setField({ emailBody: text, emailBodyHtml: html })}
            maxLength={10_000}
            disabled={isSaving}
          />
        )}
        <TextAreaField
          id="edit-summary"
          label="Ringkasan"
          value={form.summary}
          onChange={(event) => setField({ summary: event.target.value })}
          maxLength={1000}
          rows={3}
        />
        {(form.items.length > 0 || fields.hasTotal) && (
          <p className="text-xs text-muted-foreground">
            Jika angka berubah, sesuaikan juga angka yang tertulis di judul, ringkasan, atau isi
            email.
          </p>
        )}
      </fieldset>
      <SheetFooter className="border-t border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
        {errorMessage !== null && (
          <Alert variant="destructive" role="alert">
            <AlertCircleIcon />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={isSaving}
            onClick={onCancel}
            className="min-h-11 sm:min-h-9"
          >
            Batal
          </Button>
          <Button type="submit" disabled={isSaving} className="min-h-11 sm:min-h-9">
            {isSaving && <Loader2Icon data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />}
            Simpan
          </Button>
        </div>
      </SheetFooter>
    </form>
  );
}
