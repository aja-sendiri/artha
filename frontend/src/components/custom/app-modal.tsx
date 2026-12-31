import type { FormEvent, ReactNode } from 'react';
import { XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { useSheetDragDismiss } from '@/hooks/useSheetDragDismiss';
import { cn } from '@/lib/utils';

export interface AppModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  readonly confirmLabel?: string;
  readonly confirmDisabled?: boolean;
  readonly confirmVariant?: 'default' | 'destructive';
  readonly onConfirm?: () => void;
  readonly cancelLabel?: string;
  readonly cancelDisabled?: boolean;
  readonly footer?: ReactNode;
  readonly autoFocusContent?: boolean;
  readonly className?: string;
  readonly bodyClassName?: string;
}

export function AppModal({
  open,
  onOpenChange,
  title,
  description,
  children,
  onSubmit,
  confirmLabel,
  confirmDisabled = false,
  confirmVariant = 'default',
  onConfirm,
  cancelLabel = 'Batal',
  cancelDisabled = false,
  footer,
  autoFocusContent = false,
  className,
  bodyClassName,
}: AppModalProps) {
  const isMobile = useIsMobile();
  const isForm = onSubmit !== undefined;
  const hasDefaultFooter = footer === undefined && confirmLabel !== undefined;
  const onOpenAutoFocus = autoFocusContent ? undefined : (event: Event) => event.preventDefault();
  const { sheetRef, dragHandlers } = useSheetDragDismiss<HTMLDivElement>({
    open: open && isMobile,
    disabled: cancelDisabled,
    onDismiss: () => onOpenChange(false),
  });

  const renderDefaultFooterButtons = (compactDesktop: boolean) => (
    <>
      <Button
        type="button"
        variant="ghost"
        disabled={cancelDisabled}
        onClick={() => onOpenChange(false)}
        className={cn(
          'min-h-11 w-full cursor-pointer rounded-md text-foreground hover:bg-transparent hover:text-foreground/70 dark:hover:bg-transparent dark:hover:text-foreground/70',
          compactDesktop && 'sm:min-h-9 sm:flex-1',
        )}
      >
        {cancelLabel}
      </Button>
      <Button
        type={isForm ? 'submit' : 'button'}
        variant={confirmVariant}
        disabled={confirmDisabled}
        onClick={isForm ? undefined : onConfirm}
        className={cn(
          'min-h-11 w-full cursor-pointer rounded-md',
          compactDesktop && 'sm:min-h-9 sm:flex-1',
        )}
      >
        {confirmLabel}
      </Button>
    </>
  );

  const footerNode =
    footer !== undefined ? (
      isMobile ? (
        <SheetFooter className="mt-2 flex-col-reverse gap-2 p-0 pt-2">{footer}</SheetFooter>
      ) : (
        <DialogFooter className="mt-2 pt-3 pb-4 sm:pb-5">{footer}</DialogFooter>
      )
    ) : hasDefaultFooter ? (
      isMobile ? (
        <SheetFooter className="mt-2 flex-col-reverse gap-2 p-0 pt-2">
          {renderDefaultFooterButtons(false)}
        </SheetFooter>
      ) : (
        <DialogFooter className="mt-2 pt-3 pb-4 sm:pb-5">
          {renderDefaultFooterButtons(true)}
        </DialogFooter>
      )
    ) : null;

  const content = (
    <>
      <div className={cn('flex flex-col gap-4', bodyClassName)}>{children}</div>
      {footerNode}
    </>
  );

  const bodyContainerClassName = isMobile
    ? 'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
    : 'flex flex-col gap-4';

  const body = isForm ? (
    <form onSubmit={onSubmit} className={bodyContainerClassName}>
      {content}
    </form>
  ) : (
    <div className={bodyContainerClassName}>{content}</div>
  );

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          ref={sheetRef}
          side="bottom"
          showCloseButton={false}
          onOpenAutoFocus={onOpenAutoFocus}
          className={cn(
            'flex max-h-[92dvh] flex-col gap-0 overflow-hidden rounded-t-2xl border-t border-border bg-popover p-0 text-popover-foreground',
            className,
          )}
        >
          <div
            {...dragHandlers}
            className={cn(
              'shrink-0 touch-none select-none',
              !cancelDisabled && 'cursor-grab active:cursor-grabbing',
            )}
          >
            <div
              aria-hidden="true"
              className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-muted"
            />
            <SheetHeader className="flex flex-row items-start justify-between gap-3 px-4 pt-3 pb-0">
              <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-left">
                <SheetTitle className="font-heading text-base leading-none font-semibold text-foreground">
                  {title}
                </SheetTitle>
                {description !== undefined ? (
                  <SheetDescription>{description}</SheetDescription>
                ) : null}
              </div>
              <SheetClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="-mt-1 -mr-1 size-11 shrink-0 cursor-pointer rounded-full hover:bg-foreground/10 hover:text-foreground dark:hover:bg-foreground/15 dark:hover:text-foreground sm:size-9"
                >
                  <XIcon />
                  <span className="sr-only">Tutup</span>
                </Button>
              </SheetClose>
            </SheetHeader>
          </div>
          {body}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={className} onOpenAutoFocus={onOpenAutoFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description !== undefined ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}
