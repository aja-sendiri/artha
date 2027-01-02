import { useState } from 'react';
import {
  Link2Icon,
  MoreHorizontalIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { ConversationResource } from '@/features/chat/types/schema';
import {
  buildConversationShareUrl,
  getConversationDisplayTitle,
  isConversationPinned,
} from '@/features/chat/utils/chat-formatters';

export interface ChatHistoryItemProps {
  readonly conversation: ConversationResource;
  readonly isActive: boolean;
  readonly compact?: boolean;
  readonly isPinning?: boolean;
  readonly onSelect: (conversationId: string) => void;
  readonly onTogglePin?: (conversationId: string, pinned: boolean) => void;
  readonly onRequestRename?: (conversation: ConversationResource) => void;
  readonly onRequestDelete?: (conversation: ConversationResource) => void;
}

function copyConversationShareLink(conversationId: string): void {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    navigator.clipboard === undefined ||
    typeof navigator.clipboard.writeText !== 'function'
  ) {
    toast.error('Browser tidak mendukung penyalinan tautan otomatis.');
    return;
  }
  const shareUrl = buildConversationShareUrl(conversationId, window.location.origin);
  void navigator.clipboard
    .writeText(shareUrl)
    .then(() => {
      toast.success('Tautan percakapan disalin');
    })
    .catch(() => {
      toast.error('Gagal menyalin tautan percakapan.');
    });
}

export function ChatHistoryItem({
  conversation,
  isActive,
  compact = false,
  isPinning = false,
  onSelect,
  onTogglePin,
  onRequestRename,
  onRequestDelete,
}: ChatHistoryItemProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const title = getConversationDisplayTitle(conversation);
  const isPinned = isConversationPinned(conversation);
  const itemClassName = compact ? 'min-h-11 py-2' : undefined;

  return (
    <li
      className={cn(
        'group/history-item relative flex min-w-0 items-center rounded-sm transition-colors',
        isActive
          ? 'bg-primary text-primary-foreground hover:bg-primary/90'
          : 'text-foreground hover:bg-primary/10 hover:text-primary dark:hover:bg-primary/15 dark:hover:text-primary',
      )}
    >
      <Button
        type="button"
        variant="ghost"
        onClick={() => onSelect(conversation.id)}
        aria-current={isActive ? 'true' : undefined}
        className={cn(
          'h-auto min-w-0 flex-1 cursor-pointer justify-start gap-1.5 rounded-sm bg-transparent text-left font-normal text-inherit transition-colors hover:bg-transparent hover:text-inherit focus-visible:z-10 dark:hover:bg-transparent dark:hover:text-inherit',
          compact
            ? 'min-h-11 py-2 pr-12 pl-3 text-sm'
            : 'min-h-8 py-1.5 pr-8 pl-2.5 text-[13px]',
          isActive ? 'font-medium' : null,
        )}
      >
        {isPinned ? (
          <PinIcon className="size-3 shrink-0 opacity-80" aria-hidden="true" />
        ) : null}
        <span className="truncate">{title}</span>
        {isPinned ? <span className="sr-only"> (Disematkan)</span> : null}
      </Button>

      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Opsi untuk ${title}`}
            onClick={(event) => event.stopPropagation()}
            className={cn(
              'absolute right-0.5 shrink-0 cursor-pointer rounded-sm transition-opacity focus-visible:z-10 focus-visible:opacity-100 motion-reduce:transition-none',
              compact
                ? 'size-11 opacity-100'
                : cn(
                    'size-7',
                    menuOpen || isActive
                      ? 'opacity-100'
                      : 'opacity-0 group-hover/history-item:opacity-100 group-focus-within/history-item:opacity-100',
                  ),
              isActive
                ? 'text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground dark:hover:bg-primary-foreground/15 dark:hover:text-primary-foreground'
                : 'text-muted-foreground hover:bg-primary/15 hover:text-primary dark:hover:bg-primary/20 dark:hover:text-primary',
            )}
          >
            <MoreHorizontalIcon className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={4} className="w-48">
          {onTogglePin !== undefined ? (
            <DropdownMenuItem
              disabled={isPinning}
              className={itemClassName}
              onSelect={() => {
                onTogglePin(conversation.id, !isPinned);
              }}
            >
              {isPinned ? (
                <PinOffIcon className="size-4" aria-hidden="true" />
              ) : (
                <PinIcon className="size-4" aria-hidden="true" />
              )}
              <span>{isPinned ? 'Lepas sematan' : 'Sematkan'}</span>
            </DropdownMenuItem>
          ) : null}
          {onRequestRename !== undefined ? (
            <DropdownMenuItem
              className={itemClassName}
              onSelect={() => {
                onRequestRename(conversation);
              }}
            >
              <PencilIcon className="size-4" aria-hidden="true" />
              <span>Ganti nama</span>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            className={itemClassName}
            onSelect={() => {
              copyConversationShareLink(conversation.id);
            }}
          >
            <Link2Icon className="size-4" aria-hidden="true" />
            <span>Salin tautan</span>
          </DropdownMenuItem>
          {onRequestDelete !== undefined ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                className={cn(
                  itemClassName,
                  'text-destructive-soft-foreground focus:bg-destructive-soft focus:text-destructive-soft-foreground data-[variant=destructive]:text-destructive-soft-foreground data-[variant=destructive]:focus:bg-destructive-soft data-[variant=destructive]:focus:text-destructive-soft-foreground',
                )}
                onSelect={() => {
                  onRequestDelete(conversation);
                }}
              >
                <Trash2Icon className="size-4" aria-hidden="true" />
                <span>Hapus</span>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
