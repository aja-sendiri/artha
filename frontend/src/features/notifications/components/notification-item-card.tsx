import { CheckIcon, ChevronRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { NotificationItem } from '@/features/notifications/types/schema';
import {
  formatNotificationRelativeTime,
  resolveNotificationDraftPath,
} from '@/features/notifications/utils/notification-formatters';
import { cn } from '@/lib/utils';

export interface NotificationItemCardProps {
  readonly item: NotificationItem;
  readonly isMarking?: boolean;
  readonly isHighlighted?: boolean;
  readonly onOpen: (item: NotificationItem) => void;
  readonly onMarkRead: (id: string) => void;
}

export function NotificationItemCard({
  item,
  isMarking = false,
  isHighlighted = false,
  onOpen,
  onMarkRead,
}: NotificationItemCardProps) {
  const hasDraft = resolveNotificationDraftPath(item.action_draft_id) !== null;
  const isInteractive = hasDraft || !item.is_read;

  return (
    <article
      id={`notification-${item.id}`}
      data-highlighted={isHighlighted ? 'true' : undefined}
      className={cn(
        'relative flex min-h-16 scroll-mt-24 items-start gap-3 border-l-[3px] px-4 py-3.5 transition-colors duration-150 first:rounded-tl-[calc(var(--radius-xl)-1px)] last:rounded-bl-[calc(var(--radius-xl)-1px)] motion-reduce:transition-none',
        isHighlighted
          ? 'border-l-primary bg-accent dark:bg-accent/55'
          : item.is_read
            ? 'border-l-transparent bg-card'
            : 'border-l-primary bg-accent/55 dark:bg-accent/35',
        isInteractive &&
          (isHighlighted
            ? 'hover:bg-accent active:bg-primary/15 dark:hover:bg-accent/70'
            : item.is_read
              ? 'hover:bg-muted/40 active:bg-muted/65'
              : 'hover:bg-accent/90 active:bg-accent dark:hover:bg-accent/55'),
      )}
    >
      {!item.is_read ? (
        <span
          aria-hidden="true"
          className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
        />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
          <h3
            className={cn(
              'min-w-0 text-sm text-foreground',
              item.is_read ? 'font-medium' : 'font-semibold',
            )}
          >
            {isInteractive ? (
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="cursor-pointer text-left outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
              >
                {item.title}
                {!item.is_read ? <span className="sr-only"> (belum dibaca)</span> : null}
              </button>
            ) : (
              item.title
            )}
          </h3>
          <time
            dateTime={item.created_at}
            className={cn(
              'shrink-0 text-xs tabular-nums',
              item.is_read
                ? 'text-muted-foreground'
                : 'font-medium text-accent-foreground',
            )}
          >
            {formatNotificationRelativeTime(item.created_at)}
          </time>
        </div>
        <p className="text-sm break-words text-muted-foreground">{item.body}</p>
      </div>

      {!item.is_read ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={isMarking}
          title="Tandai dibaca"
          aria-label={`Tandai dibaca: ${item.title}`}
          onClick={() => onMarkRead(item.id)}
          className="relative z-10 hidden size-9 shrink-0 cursor-pointer text-accent-foreground hover:bg-primary/15 hover:text-accent-foreground disabled:cursor-not-allowed sm:inline-flex"
        >
          <CheckIcon />
        </Button>
      ) : null}
      {hasDraft ? (
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 self-center text-muted-foreground"
        />
      ) : null}
    </article>
  );
}
