import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { BellIcon, CheckCheckIcon, RefreshCwIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { NotificationKindIcon } from '@/features/notifications/components/notification-kind-icon';
import type { UseNotificationsResult } from '@/features/notifications/hooks/useNotifications';
import type { NotificationItem } from '@/features/notifications/types/schema';
import {
  buildNotificationBellAriaLabel,
  formatNotificationRelativeTime,
  formatUnreadBadge,
  groupNotificationsByDay,
  resolveNotificationHighlightPath,
  resolveNotificationKind,
} from '@/features/notifications/utils/notification-formatters';

export interface NotificationBellPopoverProps {
  readonly notifications: UseNotificationsResult;
}

const SKELETON_ROWS = [0, 1, 2] as const;

export function NotificationBellPopover({ notifications }: NotificationBellPopoverProps) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const {
    items,
    unreadCount,
    status,
    errorMessage,
    isMarkingAll,
    refresh,
    markRead,
    markAllRead,
  } = notifications;
  const badgeText = formatUnreadBadge(unreadCount);
  const ariaLabel = buildNotificationBellAriaLabel(unreadCount);
  const disableMarkAll = unreadCount === 0 || isMarkingAll || status === 'loading';

  function handleItemClick(item: NotificationItem): void {
    setOpen(false);
    if (!item.is_read) {
      void markRead(item.id).then((ok) => {
        if (!ok) {
          toast.error('Gagal menandai notifikasi sebagai sudah dibaca.');
        }
      });
    }
    const path =
      resolveNotificationKind(item.title) === 'question'
        ? '/chat'
        : resolveNotificationHighlightPath(item.id);
    if (path !== pathname) {
      void navigate(path);
    }
  }

  function handleMarkAllClick(): void {
    void markAllRead().then((ok) => {
      if (!ok) {
        toast.error('Gagal menandai semua notifikasi sebagai sudah dibaca.');
      }
    });
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={ariaLabel}
          className="relative size-7 cursor-pointer rounded-full after:absolute after:-inset-2 hover:bg-primary/15 hover:text-primary aria-expanded:bg-primary/15 aria-expanded:text-primary md:size-8 md:after:hidden dark:hover:bg-primary/20 dark:hover:text-primary dark:aria-expanded:bg-primary/20 dark:aria-expanded:text-primary"
        >
          <BellIcon />
          {badgeText !== null ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-terracotta px-1 text-[10px] font-semibold leading-none text-terracotta-foreground tabular-nums ring-2 ring-card"
            >
              {badgeText}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={16}
        className="flex max-h-[min(24rem,65vh)] w-[calc(100vw-2rem)] max-w-(--radix-popover-content-available-width) flex-col gap-0 overflow-hidden p-0 sm:w-80"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border bg-card px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-sm font-semibold text-foreground">Notifikasi</h2>
            {unreadCount > 0 ? (
              <span className="shrink-0 rounded-full border border-primary/20 bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground tabular-nums">
                {unreadCount} baru
              </span>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disableMarkAll}
            onClick={handleMarkAllClick}
            className="h-11 shrink-0 cursor-pointer px-2 text-xs text-primary underline-offset-4 transition-colors hover:bg-transparent hover:text-primary/75 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline sm:h-7 dark:hover:bg-transparent dark:hover:text-primary/80"
          >
            <CheckCheckIcon data-icon="inline-start" />
            Tandai semua dibaca
          </Button>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {status === 'loading' ? (
            <div
              aria-busy="true"
              aria-label="Memuat notifikasi"
              className="flex flex-col divide-y divide-border"
            >
              {SKELETON_ROWS.map((row) => (
                <div key={row} className="flex flex-col gap-1.5 px-3 py-2.5">
                  <Skeleton className="h-3.5 w-4/5 rounded-sm motion-reduce:animate-none" />
                  <Skeleton className="h-2.5 w-16 rounded-sm motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          ) : status === 'error' ? (
            <div role="alert" className="flex flex-col items-center gap-2.5 px-3 py-5 text-center">
              <p className="text-xs text-muted-foreground">
                {errorMessage ?? 'Gagal memuat notifikasi. Silakan coba lagi.'}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={refresh}
                className="min-h-11 cursor-pointer sm:min-h-8"
              >
                <RefreshCwIcon data-icon="inline-start" />
                Coba lagi
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-3 py-5 text-center">
              <BellIcon className="mb-1 size-5 text-muted-foreground/70" aria-hidden="true" />
              <p className="text-xs font-medium text-foreground">Belum ada notifikasi</p>
              <p className="text-[11px] text-muted-foreground">
                Notifikasi muncul saat AI bertanya, atau saat draf menunggu persetujuan dan selesai dijalankan.
              </p>
            </div>
          ) : (
            groupNotificationsByDay(items).map((group) => (
              <section key={group.label}>
                <h3 className="sticky top-0 z-10 border-b border-border bg-muted px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">
                  {group.label}
                </h3>
                <ul className="divide-y divide-border" aria-label={group.label}>
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleItemClick(item)}
                        className={
                          item.is_read
                            ? 'flex min-h-11 w-full cursor-pointer items-start gap-2.5 border-l-2 border-l-transparent bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring'
                            : 'flex min-h-11 w-full cursor-pointer items-start gap-2.5 border-l-2 border-l-primary bg-accent/60 px-3 py-2.5 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring dark:bg-accent/40 dark:hover:bg-accent/60'
                        }
                      >
                        <NotificationKindIcon item={item} />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span
                            className={
                              item.is_read
                                ? 'line-clamp-2 text-xs leading-snug font-medium text-foreground/85'
                                : 'line-clamp-2 text-xs leading-snug font-semibold text-foreground'
                            }
                          >
                            {item.title}
                            {!item.is_read ? <span className="sr-only"> (belum dibaca)</span> : null}
                          </span>
                          <span
                            className={
                              item.is_read
                                ? 'mt-0.5 text-[11px] text-muted-foreground tabular-nums'
                                : 'mt-0.5 text-[11px] font-medium text-accent-foreground tabular-nums'
                            }
                          >
                            {formatNotificationRelativeTime(item.created_at)}
                          </span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>

        <div className="border-t border-border bg-card p-1.5">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="min-h-11 w-full cursor-pointer justify-center text-xs font-medium text-foreground underline-offset-4 hover:bg-transparent hover:text-foreground hover:underline sm:min-h-7 dark:hover:bg-transparent dark:hover:text-foreground"
          >
            <Link to="/notifications" onClick={() => setOpen(false)}>
              Lihat semua notifikasi
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
