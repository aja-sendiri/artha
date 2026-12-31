import {
  CalendarIcon,
  CheckIcon,
  ChevronRightIcon,
  FileIcon,
  LogOutIcon,
  MailIcon,
  PackageIcon,
  PencilIcon,
  RotateCcwIcon,
  SendIcon,
  ShieldOffIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UnplugIcon,
  UserIcon,
  UsersIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import { ListItemCard } from '@/components/custom/list-item-card';
import { extractAuditNote, formatAuditEventLabel, formatTimestampId } from '@/features/approvals';
import type { AuditLogs } from '@/features/settings/types/schema';
import { cn } from '@/lib/utils';

const EVENT_ICONS: Record<string, LucideIcon> = {
  approval_edited: PencilIcon,
  approval_approved: CheckIcon,
  approval_executed: CheckIcon,
  approval_rejected: XIcon,
  approval_retried: RotateCcwIcon,
  approval_failed: TriangleAlertIcon,
  email_sent: MailIcon,
  email_skipped: TriangleAlertIcon,
  email_failed: TriangleAlertIcon,
  approval_deleted: Trash2Icon,
  gmail_connected: MailIcon,
  gmail_disconnected: UnplugIcon,
  google_workspace_connected: FileIcon,
  google_workspace_disconnected: UnplugIcon,
  google_calendar_connected: CalendarIcon,
  google_calendar_disconnected: UnplugIcon,
  telegram_connected: SendIcon,
  telegram_disconnected: UnplugIcon,
  google_file_linked: FileIcon,
  google_file_synced: CheckIcon,
  google_file_unlinked: UnplugIcon,
  policy_revoked: ShieldOffIcon,
  product_created: PackageIcon,
  product_updated: PackageIcon,
  contact_created: UsersIcon,
  contact_updated: UsersIcon,
  'profile.updated': UserIcon,
  'auth.logout': LogOutIcon,
};

function getAuditSubject(item: AuditLogs['items'][number]): string | null {
  if (item.entity_type === 'product' || item.entity_type === 'contact') {
    return typeof item.metadata.name === 'string' ? item.metadata.name : null;
  }
  if (item.entity_type !== 'action_draft') return null;
  if (item.draft_title !== null) return item.draft_title;
  return typeof item.metadata.title === 'string' ? item.metadata.title : 'Draf sudah dihapus';
}

function getAuditDetail(metadata: Record<string, unknown>): string | null {
  return typeof metadata.file_name === 'string' ? metadata.file_name : extractAuditNote(metadata);
}

export function AuditLogRow({
  item,
  onSelect,
}: {
  readonly item: AuditLogs['items'][number];
  readonly onSelect: (item: AuditLogs['items'][number]) => void;
}) {
  const Icon = EVENT_ICONS[item.event] ?? FileIcon;
  const subject = getAuditSubject(item);
  const detail = getAuditDetail(item.metadata);
  const label = formatAuditEventLabel(item.event, item.metadata);
  const isDanger = Icon === TriangleAlertIcon || item.event === 'approval_rejected';
  const isApproved = Icon === CheckIcon;

  return (
    <ListItemCard as="li" className="flex min-h-16 items-center gap-3 px-4 py-3">
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg border',
          isDanger && 'border-border bg-destructive/10 text-destructive',
          isApproved &&
            'border-success-border bg-success-soft text-success-soft-foreground',
          !isDanger && !isApproved && 'border-border bg-accent text-accent-foreground',
        )}
      >
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <button
            type="button"
            onClick={() => onSelect(item)}
            className="cursor-pointer text-left text-sm font-medium outline-none transition-colors duration-150 group-hover:text-primary after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset motion-reduce:transition-none"
          >
            {label}
          </button>
          {subject !== null ? (
            <span className="line-clamp-1 text-sm break-words">{subject}</span>
          ) : null}
          {detail !== null ? (
            <span className="line-clamp-1 text-xs break-words text-muted-foreground">{detail}</span>
          ) : null}
        </div>
        <time
          dateTime={item.created_at}
          className="shrink-0 text-xs text-muted-foreground tabular-nums"
        >
          {formatTimestampId(item.created_at)}
        </time>
      </div>
      <ChevronRightIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none"
      />
    </ListItemCard>
  );
}
