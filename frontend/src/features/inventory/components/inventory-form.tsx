import { useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { FieldLabel } from '@/components/custom/field-label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SheetFooter } from '@/components/ui/sheet';
import { ApiError } from '@/lib/api-client';

export interface InventoryFieldProps extends ComponentProps<'input'> {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
}

export function InventoryField({ id, label, hint, ...props }: InventoryFieldProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FieldLabel htmlFor={id} required={props.required}>
        {label}
      </FieldLabel>
      <Input
        id={id}
        className="h-11 sm:h-9"
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        {...props}
      />
      {hint !== undefined ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface InventoryFormProps {
  readonly children: ReactNode;
  readonly onSave: () => Promise<string>;
  readonly onSaved: () => void;
  readonly onConflict: () => void;
  readonly onCancel: () => void;
}

export function InventoryForm({
  children,
  onSave,
  onSaved,
  onConflict,
  onCancel,
}: InventoryFormProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (isSaving) {
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    try {
      toast.success(`${await onSave()} disimpan`);
      onSaved();
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error && error.message !== ''
          ? error.message
          : 'Gagal menyimpan. Silakan coba lagi.',
      );
      setIsSaving(false);
      if (error instanceof ApiError && error.status === 409) {
        onConflict();
      }
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="flex min-h-0 flex-1 flex-col"
    >
      <fieldset
        disabled={isSaving}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4"
      >
        {children}
      </fieldset>
      <SheetFooter className="border-t border-border">
        {errorMessage !== null ? (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isSaving}
            onClick={onCancel}
            className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
          >
            Batal
          </Button>
          <Button
            type="submit"
            disabled={isSaving}
            className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
          >
            {isSaving ? 'Menyimpan...' : 'Simpan'}
          </Button>
        </div>
      </SheetFooter>
    </form>
  );
}
