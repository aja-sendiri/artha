import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface DashboardWidgetFrameProps {
  readonly children: ReactNode;
  readonly className?: string | undefined;
  readonly interactive?: boolean | undefined;
}

export function DashboardWidgetFrame({
  children,
  className,
  interactive = false,
}: DashboardWidgetFrameProps) {
  return (
    <div
      className={cn(
        'group/widget flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground transition-colors duration-150 ease-in-out hover:border-primary/35 motion-reduce:transition-none',
        interactive && 'cursor-grab select-none active:cursor-grabbing',
        className,
      )}
    >
      {children}
    </div>
  );
}
