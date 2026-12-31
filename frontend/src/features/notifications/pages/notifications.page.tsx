import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useOptimisticSearchParams } from 'nuqs/adapters/react-router/v8';
import { BellIcon, CheckCheckIcon, RefreshCwIcon } from 'lucide-react';
import { toast } from 'sonner';
import { DataTabs, type DataTabItem } from '@/components/custom/data-tabs';
import { ListItemCard, ListStack } from '@/components/custom/list-item-card';
import { PageHeader } from '@/components/custom/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { NotificationDetailSheet } from '@/features/notifications/components/notification-detail-sheet';
import { NotificationItemCard } from '@/features/notifications/components/notification-item-card';
import { NotificationPagination } from '@/features/notifications/components/notification-pagination';
import { isNotificationsPageOutOfRange } from '@/features/notifications/hooks/notifications-url-state';
import type { UseNotificationsResult } from '@/features/notifications/hooks/useNotifications';
import { useNotificationsFeed } from '@/features/notifications/hooks/useNotificationsFeed';
import { useNotificationsUrlState } from '@/features/notifications/hooks/useNotificationsUrlState';
import type { NotificationFilter, NotificationItem } from '@/features/notifications/types/schema';
import {
  groupNotificationsByDay,
  resolveNotificationPath,
} from '@/features/notifications/utils/notification-formatters';
import { normalizeUuidParam } from '@/lib/url-state';

export interface NotificationsPageProps {
  readonly notifications: UseNotificationsResult;
}

const SKELETON_ITEMS = [0, 1, 2, 3] as const;

export function NotificationsPage({ notifications }: NotificationsPageProps) {
  const navigate = useNavigate();
  const searchParams = useOptimisticSearchParams();
  const highlightedId = normalizeUuidParam(searchParams.get('highlight'));
  const scrolledHighlightRef = useRef<string | null>(null);
  const {
    activeWorkspaceId,
    unreadCount: headerUnreadCount,
    isMarkingAll,
    markingId,
    revision,
    markRead,
    markAllRead,
  } = notifications;
  const { filter, page, limit, offset, setFilter, setLimit, setPage } =
    useNotificationsUrlState();
  const previousWorkspaceIdRef = useRef<string | null>(activeWorkspaceId);
  const [selectedNotification, setSelectedNotification] = useState<NotificationItem | null>(null);

  useLayoutEffect(() => {
    const previousWorkspaceId = previousWorkspaceIdRef.current;
    previousWorkspaceIdRef.current = activeWorkspaceId;
    if (previousWorkspaceId !== activeWorkspaceId) {
      setSelectedNotification(null);
    }
    if (
      previousWorkspaceId !== null &&
      activeWorkspaceId !== null &&
      previousWorkspaceId !== activeWorkspaceId &&
      page !== 1
    ) {
      setPage(1);
    }
  }, [activeWorkspaceId, page, setPage]);

  const feed = useNotificationsFeed({
    activeWorkspaceId,
    filter,
    limit,
    offset,
    revision,
  });

  const effectiveUnreadCount =
    feed.status === 'ready' ? feed.unreadCount : headerUnreadCount;
  const total = feed.meta?.total ?? 0;
  const outOfRange =
    feed.status === 'ready' && isNotificationsPageOutOfRange(total, page, limit);
  const disableMarkAll = effectiveUnreadCount === 0 || isMarkingAll;

  useEffect(() => {
    if (highlightedId === null || feed.status !== 'ready') {
      return;
    }
    if (scrolledHighlightRef.current === highlightedId) {
      return;
    }
    const target = document.getElementById(`notification-${highlightedId}`);
    if (target === null) {
      return;
    }
    scrolledHighlightRef.current = highlightedId;
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [feed.status, feed.items, highlightedId]);

  const tabs: readonly DataTabItem<NotificationFilter>[] = [
    {
      value: 'all',
      label: 'Semua',
    },
    {
      value: 'unread',
      label: 'Belum dibaca',
      count: effectiveUnreadCount,
    },
  ];

  function handleMarkRead(id: string): void {
    void markRead(id).then((ok) => {
      if (!ok) {
        toast.error('Gagal menandai notifikasi sebagai sudah dibaca.');
      }
    });
  }

  function handleOpenItem(item: NotificationItem): void {
    if (!item.is_read) {
      handleMarkRead(item.id);
    }
    const path = resolveNotificationPath(item);
    if (path !== null) {
      void navigate(path);
      return;
    }
    setSelectedNotification(item.is_read ? item : { ...item, is_read: true });
  }

  function handleMarkAllRead(): void {
    void markAllRead().then((ok) => {
      if (!ok) {
        toast.error('Gagal menandai semua notifikasi sebagai sudah dibaca.');
      }
    });
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      <PageHeader
        title="Notifikasi"
        description="Riwayat status draf persetujuan dan email terkirim."
        trailingClassName="hidden sm:flex"
        trailing={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disableMarkAll}
            onClick={handleMarkAllRead}
            className="min-h-9 shrink-0 cursor-pointer px-2 text-primary underline-offset-4 transition-colors hover:bg-transparent hover:text-primary/75 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline dark:hover:bg-transparent dark:hover:text-primary/80"
          >
            <CheckCheckIcon data-icon="inline-start" />
            Tandai semua dibaca
          </Button>
        }
      />

      <DataTabs
        value={filter}
        onValueChange={setFilter}
        tabs={tabs}
        variant="primary"
        compactMobile
        trailing={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disableMarkAll}
            onClick={handleMarkAllRead}
            aria-label="Tandai semua dibaca"
            className="relative ml-auto h-7 shrink-0 cursor-pointer gap-1 px-0 text-xs text-primary underline-offset-4 transition-colors before:absolute before:inset-x-0 before:-inset-y-2 has-data-[icon=inline-start]:pl-0 hover:bg-transparent hover:text-primary/75 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline sm:hidden dark:hover:bg-transparent dark:hover:text-primary/80"
          >
            <CheckCheckIcon data-icon="inline-start" aria-hidden="true" />
            <span className="hidden min-[360px]:inline">Tandai semua dibaca</span>
            <span className="min-[360px]:hidden">Tandai dibaca</span>
          </Button>
        }
      >
        {feed.status === 'loading' ? (
          <ListStack aria-busy="true" aria-label="Memuat daftar notifikasi">
            {SKELETON_ITEMS.map((index) => (
              <ListItemCard
                as="div"
                interactive={false}
                key={index}
                className="flex flex-col gap-2 px-4 py-3.5"
              >
                <Skeleton className="h-4 w-1/3 rounded-sm motion-reduce:animate-none" />
                <Skeleton className="h-3.5 w-4/5 rounded-sm motion-reduce:animate-none" />
                <Skeleton className="h-3 w-24 rounded-sm motion-reduce:animate-none" />
              </ListItemCard>
            ))}
          </ListStack>
        ) : feed.status === 'error' ? (
          <Alert variant="destructive">
            <AlertTitle>Gagal memuat notifikasi</AlertTitle>
            <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span>{feed.errorMessage ?? 'Terjadi kesalahan saat memuat notifikasi.'}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={feed.retry}
                className="min-h-11 shrink-0 cursor-pointer sm:min-h-8"
              >
                <RefreshCwIcon data-icon="inline-start" />
                Coba lagi
              </Button>
            </AlertDescription>
          </Alert>
        ) : outOfRange ? (
          <Empty className="min-h-64 rounded-xl border border-dashed border-border bg-card py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BellIcon />
              </EmptyMedia>
              <EmptyTitle>Halaman tidak ditemukan</EmptyTitle>
              <EmptyDescription>
                Nomor halaman melebihi jumlah notifikasi yang tersedia saat ini.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPage(1)}
                className="min-h-11 cursor-pointer sm:min-h-9"
              >
                Kembali ke halaman 1
              </Button>
            </EmptyContent>
          </Empty>
        ) : feed.items.length === 0 ? (
          <Empty className="min-h-64 rounded-xl border border-dashed border-border bg-card py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BellIcon />
              </EmptyMedia>
              <EmptyTitle>
                {filter === 'unread'
                  ? 'Semua notifikasi sudah dibaca'
                  : 'Belum ada notifikasi'}
              </EmptyTitle>
              <EmptyDescription>
                {filter === 'unread'
                  ? 'Tidak ada notifikasi belum dibaca di workspace ini.'
                  : 'Notifikasi muncul saat draf menunggu persetujuan, selesai dijalankan, atau gagal diproses.'}
              </EmptyDescription>
            </EmptyHeader>
            {filter === 'unread' ? (
              <EmptyContent>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setFilter('all')}
                  className="min-h-11 cursor-pointer sm:min-h-9"
                >
                  Reset filter
                </Button>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <div className="flex flex-col gap-4">
            {groupNotificationsByDay(feed.items).map((group) => (
              <section key={group.label} className="flex flex-col gap-2">
                <h2 className="text-sm font-semibold text-foreground">{group.label}</h2>
                <ListStack>
                  {group.items.map((item) => (
                    <NotificationItemCard
                      key={item.id}
                      item={item}
                      isMarking={markingId === item.id}
                      isHighlighted={highlightedId === item.id}
                      onOpen={handleOpenItem}
                      onMarkRead={handleMarkRead}
                    />
                  ))}
                </ListStack>
              </section>
            ))}
            <NotificationPagination
              total={total}
              page={page}
              limit={limit}
              isBusy={feed.isRefreshing}
              onPageChange={setPage}
              onLimitChange={setLimit}
            />
          </div>
        )}
      </DataTabs>

      <NotificationDetailSheet
        item={selectedNotification}
        isMarking={selectedNotification !== null && markingId === selectedNotification.id}
        onOpenChange={(open) => {
          if (!open) setSelectedNotification(null);
        }}
        onMarkRead={(id) => {
          handleMarkRead(id);
          setSelectedNotification((current) =>
            current !== null && current.id === id ? { ...current, is_read: true } : current,
          );
        }}
      />
    </div>
  );
}
