import { useId, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Link2Icon, UnlinkIcon } from 'lucide-react';
import { sanitizeLinkHref } from '@/components/custom/rich-text-utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export function RichTextLinkControl({
  editor,
  active,
  disabled,
}: {
  readonly editor: Editor;
  readonly active: boolean;
  readonly disabled: boolean;
}) {
  const urlInputId = useId();
  const [open, setOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (nextOpen) {
      const existing = editor.getAttributes('link').href;
      setUrlInput(typeof existing === 'string' ? existing : '');
      setUrlError(null);
    }
  }

  function applyLink(): void {
    const trimmed = urlInput.trim();
    if (trimmed === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setOpen(false);
      return;
    }
    const safeHref = sanitizeLinkHref(trimmed);
    if (safeHref === null) {
      setUrlError('Gunakan tautan http://, https://, atau mailto:.');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: safeHref }).run();
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Tautan"
          title="Tautan"
          aria-pressed={active}
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          className={cn(
            'inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors sm:size-7',
            'hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            'disabled:cursor-not-allowed disabled:opacity-50',
            active && 'bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary',
          )}
        >
          <Link2Icon className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-[min(18rem,calc(100vw-1.5rem))] p-3">
        <div className="flex flex-col gap-2">
          <label htmlFor={urlInputId} className="text-xs font-medium text-foreground">
            Masukkan URL tautan
          </label>
          <Input
            id={urlInputId}
            type="url"
            value={urlInput}
            placeholder="https://contoh.id"
            onChange={(event) => {
              setUrlInput(event.target.value);
              if (urlError !== null) {
                setUrlError(null);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applyLink();
              }
            }}
            className="min-h-11 text-base sm:min-h-9 sm:text-sm"
          />
          {urlError !== null && (
            <p role="alert" className="text-xs text-destructive">
              {urlError}
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            {active ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  editor.chain().focus().extendMarkRange('link').unsetLink().run();
                  setOpen(false);
                }}
                className="min-h-11 cursor-pointer sm:min-h-7"
              >
                <UnlinkIcon className="size-3.5" />
                Hapus
              </Button>
            ) : (
              <span />
            )}
            <Button type="button" size="sm" onClick={applyLink} className="min-h-11 cursor-pointer sm:min-h-7">
              Terapkan
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
