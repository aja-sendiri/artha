import {
  BellIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  HourglassIcon,
  MailCheckIcon,
  MessageCircleQuestionMarkIcon,
  type LucideIcon,
} from 'lucide-react';
import type { NotificationItem } from '@/features/notifications/types/schema';
import {
  resolveNotificationKind,
  type NotificationKind,
} from '@/features/notifications/utils/notification-formatters';
import { cn } from '@/lib/utils';

const KIND_CONFIG: Record<
  NotificationKind,
  { readonly icon: LucideIcon; readonly className: string }
> = {
  question: {
    icon: MessageCircleQuestionMarkIcon,
    className: 'bg-terracotta-soft text-terracotta-soft-foreground',
  },
  pending: { icon: HourglassIcon, className: 'bg-terracotta-soft text-terracotta-soft-foreground' },
  sent: { icon: MailCheckIcon, className: 'bg-primary/10 text-primary' },
  recorded: { icon: CircleCheckIcon, className: 'bg-primary/10 text-primary' },
  failed: { icon: CircleAlertIcon, className: 'bg-destructive/10 text-destructive' },
  other: { icon: BellIcon, className: 'bg-muted text-muted-foreground' },
};

export interface NotificationKindIconProps {
  readonly item: NotificationItem;
}

export function NotificationKindIcon({ item }: NotificationKindIconProps) {
  const { icon: Icon, className } = KIND_CONFIG[resolveNotificationKind(item.title)];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex size-8 shrink-0 items-center justify-center rounded-full',
        className,
      )}
    >
      <Icon className="size-4" />
      {!item.is_read ? (
        <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-terracotta ring-2 ring-card" />
      ) : null}
    </span>
  );
}
