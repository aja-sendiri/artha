import type { NotificationItem } from '@/features/notifications/types/schema';
import { normalizeUuidParam } from '@/lib/url-state';

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export type NotificationKind = 'question' | 'pending' | 'sent' | 'recorded' | 'failed' | 'other';

export function resolveNotificationKind(title: string): NotificationKind {
  if (title === 'AI menunggu jawaban Anda') return 'question';
  if (title === 'Draf menunggu persetujuan') return 'pending';
  if (title === 'Email terkirim') return 'sent';
  if (/gagal|tidak terkirim/i.test(title)) return 'failed';
  return title.endsWith(' dicatat') ? 'recorded' : 'other';
}

export interface NotificationGroup {
  readonly label: 'Hari ini' | 'Sebelumnya';
  readonly items: readonly NotificationItem[];
}

export function groupNotificationsByDay(
  items: readonly NotificationItem[],
  nowMs: number = Date.now(),
): NotificationGroup[] {
  const startOfToday = new Date(nowMs).setHours(0, 0, 0, 0);
  const isToday = (item: NotificationItem) => Date.parse(item.created_at) >= startOfToday;
  const groups: NotificationGroup[] = [
    { label: 'Hari ini', items: items.filter(isToday) },
    { label: 'Sebelumnya', items: items.filter((item) => !isToday(item)) },
  ];
  return groups.filter((group) => group.items.length > 0);
}

export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }
  const normalized = Math.trunc(count);
  if (normalized <= 0) {
    return null;
  }
  return normalized >= 10 ? '9+' : String(normalized);
}

export function buildNotificationBellAriaLabel(unreadCount: number): string {
  const safeCount = Number.isFinite(unreadCount) ? Math.max(0, Math.trunc(unreadCount)) : 0;
  if (safeCount === 0) {
    return 'Notifikasi';
  }
  return `Notifikasi, ${safeCount} belum dibaca`;
}

export function resolveNotificationDraftPath(actionDraftId: string | null): string | null {
  const normalized = normalizeUuidParam(actionDraftId);
  if (normalized === null) {
    return null;
  }
  return `/approvals?draft=${encodeURIComponent(normalized)}`;
}

export function resolveNotificationPath(item: NotificationItem): string | null {
  return resolveNotificationKind(item.title) === 'question'
    ? '/chat'
    : resolveNotificationDraftPath(item.action_draft_id);
}

export function resolveNotificationHighlightPath(notificationId: string): string {
  const normalized = normalizeUuidParam(notificationId);
  if (normalized === null) {
    return '/notifications';
  }
  return `/notifications?highlight=${encodeURIComponent(normalized)}`;
}

export function formatNotificationRelativeTime(
  isoString: string,
  nowMs: number = Date.now(),
): string {
  const timestamp = Date.parse(isoString);
  if (Number.isNaN(timestamp)) {
    return '-';
  }

  const diffSeconds = Math.floor((nowMs - timestamp) / 1000);
  if (diffSeconds < 60) {
    return 'Baru saja';
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes} menit lalu`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} jam lalu`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    return 'Kemarin';
  }
  if (diffDays < 7) {
    return `${diffDays} hari lalu`;
  }

  return SHORT_DATE_FORMATTER.format(new Date(timestamp));
}
