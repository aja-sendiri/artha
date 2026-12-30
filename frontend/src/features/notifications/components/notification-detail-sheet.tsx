import { CheckIcon, ExternalLinkIcon } from 'lucide-react';
import { Link } from 'react-router';
import { DetailGrid, DetailItem } from '@/components/custom/detail-item';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatTimestampId } from '@/features/approvals';
import { NotificationKindIcon } from '@/features/notifications/components/notification-kind-icon';
import type { NotificationItem } from '@/features/notifications/types/schema';
import { resolveNotificationPath } from '@/features/notifications/utils/notification-formatters';
import { cn } from '@/lib/utils';

export interface NotificationDetailSheetProps {
  readonly item: NotificationItem | null;
  readonly isMarking: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onMarkRead: (id: string) => void;
}

export function NotificationDetailSheet({
  item,
  isMarking,
  onOpenChange,
  onMarkRead,
}: NotificationDetailSheetProps) {
  const targetPath = item !== null ? resolveNotificationPath(item) : null;

  return (
    <Sheet open={item !== null} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        {item !== null ? (
          <>
            <SheetHeader className="border-b border-border pb-4">
              <div className="flex items-start gap-3 pr-8">
                <NotificationKindIcon item={item} />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SheetTitle className="text-base">{item.title}</SheetTitle>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[11px]',
                        item.is_read
                          ? 'border-border bg-muted/60 text-muted-foreground'
                          : 'border-primary/30 bg-accent text-accent-foreground',
                      )}
                    >
                      {item.is_read ? 'Sudah dibaca' : 'Belum dibaca'}
                    </Badge>
                  </div>
                  <SheetDescription className="tabular-nums">
                    {formatTimestampId(item.created_at)}
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              <div className="rounded-lg border border-border bg-muted/40 p-3.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground">
                {item.body}
              </div>

              <DetailGrid>
                <DetailItem label="Waktu diterima" value={formatTimestampId(item.created_at)} fullWidth />
                <DetailItem label="Status" value={item.is_read ? 'Sudah dibaca' : 'Belum dibaca'} />
              </DetailGrid>
            </div>

            {!item.is_read || targetPath !== null ? (
              <SheetFooter className="border-t border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
                <div className="grid grid-cols-1 gap-2 sm:flex sm:justify-end">
                  {!item.is_read ? (
                    <Button
                      type="button"
                      variant={targetPath !== null ? 'outline' : 'default'}
                      disabled={isMarking}
                      onClick={() => onMarkRead(item.id)}
                      className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
                    >
                      <CheckIcon data-icon="inline-start" />
                      Tandai dibaca
                    </Button>
                  ) : null}
                  {targetPath !== null ? (
                    <Button asChild className="min-h-11 cursor-pointer sm:min-h-9">
                      <Link to={targetPath}>
                        <ExternalLinkIcon data-icon="inline-start" />
                        Buka terkait
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </SheetFooter>
            ) : null}
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
