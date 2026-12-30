import { ListPagination } from '@/components/custom/list-pagination';
import {
  MAX_NOTIFICATIONS_OFFSET,
  NOTIFICATION_PAGE_LIMITS,
  type NotificationsUrlLimit,
} from '@/features/notifications/hooks/notifications-url-state';

export interface NotificationPaginationProps {
  readonly total: number;
  readonly page: number;
  readonly limit: NotificationsUrlLimit;
  readonly isBusy?: boolean;
  readonly onPageChange: (nextPage: number) => void;
  readonly onLimitChange: (nextLimit: NotificationsUrlLimit) => void;
}

export function NotificationPagination(props: NotificationPaginationProps) {
  return (
    <ListPagination
      {...props}
      limits={NOTIFICATION_PAGE_LIMITS}
      itemLabel="notifikasi"
      ariaLabel="Navigasi halaman notifikasi"
      limitAriaLabel="Jumlah notifikasi per halaman"
      maxOffset={MAX_NOTIFICATIONS_OFFSET}
    />
  );
}
