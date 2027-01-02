import { useId, useState, type FormEvent } from 'react';
import { AlertCircleIcon } from 'lucide-react';
import { toast } from 'sonner';
import { FieldLabel } from '@/components/custom/field-label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { MAX_CONVERSATION_TITLE_CHARS } from '@/features/chat/hooks/chat-state';
import { resolveDeleteConversationError } from '@/features/chat/hooks/useChatConversations';
import type { ConversationResource } from '@/features/chat/types/schema';
import { getConversationDisplayTitle } from '@/features/chat/utils/chat-formatters';

export interface ChatRenameConversationDialogProps {
  readonly conversation: ConversationResource | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onRename: (
    conversationId: string,
    title: string,
  ) => Promise<ConversationResource | null | void>;
}

export function ChatRenameConversationDialog({
  conversation,
  open,
  onOpenChange,
  onRename,
}: ChatRenameConversationDialogProps) {
  const inputId = useId();
  const errorId = useId();
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [prevKey, setPrevKey] = useState('');

  const currentTitle = conversation !== null ? (conversation.title?.trim() ?? '') : '';
  const dialogKey = `${open ? '1' : '0'}\0${conversation?.id ?? ''}`;
  if (prevKey !== dialogKey) {
    setPrevKey(dialogKey);
    if (open) {
      setDraft(currentTitle);
      setErrorMessage(null);
      setSaving(false);
    } else if (!saving) {
      setErrorMessage(null);
    }
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (saving) {
      return;
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (conversation === null || saving) {
      return;
    }
    const trimmed = draft.trim();
    if (trimmed === '') {
      setErrorMessage('Nama percakapan tidak boleh kosong.');
      return;
    }
    if (trimmed.length > MAX_CONVERSATION_TITLE_CHARS) {
      setErrorMessage(`Nama percakapan maksimal ${MAX_CONVERSATION_TITLE_CHARS} karakter.`);
      return;
    }
    if (trimmed === currentTitle) {
      onOpenChange(false);
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    try {
      const result = await onRename(conversation.id, trimmed);
      if (result !== null) {
        toast.success('Nama percakapan diperbarui');
      }
      onOpenChange(false);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error && error.message.trim() !== ''
          ? error.message
          : 'Gagal mengganti nama percakapan.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ganti nama percakapan</DialogTitle>
          <DialogDescription>
            Ubah judul percakapan agar lebih mudah ditemukan di riwayat.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <FieldLabel htmlFor={inputId} required>
              Nama percakapan
            </FieldLabel>
            <Input
              id={inputId}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (errorMessage !== null) {
                  setErrorMessage(null);
                }
              }}
              maxLength={MAX_CONVERSATION_TITLE_CHARS}
              disabled={saving}
              autoFocus
              placeholder="Contoh: Analisis stok kopi Maret"
              aria-invalid={errorMessage !== null}
              aria-describedby={errorMessage !== null ? errorId : undefined}
              className="min-h-11 text-base sm:min-h-9 sm:text-sm"
            />
            {errorMessage !== null ? (
              <Alert
                id={errorId}
                variant="destructive"
                role="alert"
                className="border-destructive-border bg-destructive-soft px-3 py-2 text-destructive-soft-foreground *:data-[slot=alert-description]:text-destructive-soft-foreground"
              >
                <AlertCircleIcon className="size-4" aria-hidden="true" />
                <AlertDescription className="text-sm">{errorMessage}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => handleOpenChange(false)}
              className="min-h-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-9"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={saving || draft.trim() === ''}
              className="min-h-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-9"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface ChatDeleteConversationDialogProps {
  readonly conversation: ConversationResource | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirmDelete: (conversationId: string) => Promise<boolean | void>;
}

export function ChatDeleteConversationDialog({
  conversation,
  open,
  onOpenChange,
  onConfirmDelete,
}: ChatDeleteConversationDialogProps) {
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [prevKey, setPrevKey] = useState('');

  const dialogKey = `${open ? '1' : '0'}\0${conversation?.id ?? ''}`;
  if (prevKey !== dialogKey) {
    setPrevKey(dialogKey);
    if (open) {
      setErrorMessage(null);
      setDeleting(false);
    } else if (!deleting) {
      setErrorMessage(null);
    }
  }

  const displayTitle =
    conversation !== null ? getConversationDisplayTitle(conversation) : 'percakapan ini';

  const handleOpenChange = (nextOpen: boolean) => {
    if (deleting) {
      return;
    }
    onOpenChange(nextOpen);
  };

  const handleConfirm = async () => {
    if (conversation === null || deleting) {
      return;
    }
    setDeleting(true);
    setErrorMessage(null);
    try {
      await onConfirmDelete(conversation.id);
      onOpenChange(false);
    } catch (error: unknown) {
      setErrorMessage(resolveDeleteConversationError(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle>Hapus percakapan secara permanen?</AlertDialogTitle>
          <AlertDialogDescription>
            Percakapan &ldquo;{displayTitle}&rdquo; beserta seluruh pesan dan riwayat{' '}
            <em>run</em> akan dihapus permanen. Draf aksi dan log <em>audit</em> yang sudah
            dibuat tetap tersimpan aman.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {errorMessage !== null ? (
          <Alert
            variant="destructive"
            role="alert"
            className="border-destructive-border bg-destructive-soft px-3 py-2 text-destructive-soft-foreground *:data-[slot=alert-description]:text-destructive-soft-foreground"
          >
            <AlertCircleIcon className="size-4" aria-hidden="true" />
            <AlertDescription className="text-sm">{errorMessage}</AlertDescription>
          </Alert>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={deleting}
            className="min-h-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-9"
          >
            Batal
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleting}
            onClick={(event) => {
              event.preventDefault();
              void handleConfirm();
            }}
            className="min-h-11 cursor-pointer border border-destructive-border disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-9"
          >
            {deleting ? 'Menghapus...' : 'Hapus permanen'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
