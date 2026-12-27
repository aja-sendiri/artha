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
  readonly onOpen: (item: NotificationItem) => void;
  readonly onMarkRead: (id: string) => void;
}

export function NotificationItemCard({
  item,
  isMarking = false,
  onOpen,
  onMarkRead,
}: NotificationItemCardProps) {
  const hasDraft = resolveNotificationDraftPath(item.action_draft_id) !== null;
  const isInteractive = hasDraft || !item.is_read;

  return (
    <article
      className={cn(
        'relative flex min-h-16 items-start gap-3 px-4 py-3.5 transition-colors duration-150 motion-reduce:transition-none',
        isInteractive && 'hover:bg-muted/35 active:bg-muted/60',
        !item.is_read && 'bg-primary/5',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-1.5 size-2 shrink-0 rounded-full',
          item.is_read ? 'bg-transparent' : 'bg-terracotta',
        )}
      />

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
            className="shrink-0 text-xs text-muted-foreground tabular-nums"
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
          className="relative z-10 hidden size-9 shrink-0 cursor-pointer disabled:cursor-not-allowed sm:inline-flex"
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
