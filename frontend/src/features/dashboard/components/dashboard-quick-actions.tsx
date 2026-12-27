import { ArrowRightIcon, CheckSquareIcon, FolderIcon, MessageSquareIcon } from 'lucide-react';
import { Link } from 'react-router';
import { DashboardWidgetFrame } from '@/features/dashboard/components/dashboard-widget-frame';
import { DashboardWidgetMenu } from '@/features/dashboard/components/dashboard-widget-menu';
import type { DashboardRange } from '@/features/dashboard/types/schema';
import { cn } from '@/lib/utils';

const QUICK_ACTION_ITEMS = [
  {
    id: 'chat',
    label: 'Chat AI',
    description: 'Minta bantuan analisis atau susun usulan aksi.',
    path: '/chat',
    icon: MessageSquareIcon,
    primary: true,
  },
  {
    id: 'files',
    label: 'Files',
    description: 'Unggah dan kelola dokumen konteks workspace.',
    path: '/files',
    icon: FolderIcon,
    primary: false,
  },
  {
    id: 'approvals',
    label: 'Persetujuan',
    description: 'Tinjau usulan aksi yang menunggu keputusan.',
    path: '/approvals',
    icon: CheckSquareIcon,
    primary: false,
  },
] as const;

export interface DashboardQuickActionsProps {
  readonly interactive?: boolean | undefined;
  readonly compact?: boolean | undefined;
  readonly range?: DashboardRange | undefined;
  readonly onRefresh?: (() => void) | undefined;
  readonly onRangeChange?: ((nextRange: DashboardRange) => void) | undefined;
  readonly onHideWidget?: (() => void) | undefined;
}

export function DashboardQuickActions({
  interactive = false,
  compact = false,
  range,
  onRefresh,
  onRangeChange,
  onHideWidget,
}: DashboardQuickActionsProps) {
  return (
    <DashboardWidgetFrame interactive={interactive}>
      <div className={cn('@container flex h-full min-h-0 flex-col justify-center', compact ? 'gap-2.5 p-3' : 'gap-2 px-4 py-3')}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-xs font-medium text-muted-foreground">Aksi Cepat</h2>
          <DashboardWidgetMenu
            label="Aksi Cepat"
            range={range}
            onRefresh={onRefresh}
            onRangeChange={onRangeChange}
            onHideWidget={onHideWidget}
            alwaysVisible={compact}
          />
        </div>
        <div className={cn('grid gap-2.5', compact ? 'grid-cols-1' : 'grid-cols-1 @md:grid-cols-3')}>
          {QUICK_ACTION_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                to={item.path}
                className={cn(
                  'dashboard-no-drag group flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  item.primary
                    ? 'border-primary/25 bg-accent/60 hover:bg-accent'
                    : 'border-border bg-background/50 hover:bg-muted/60',
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-md',
                      item.primary
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-foreground',
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{item.label}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </div>
                <ArrowRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none"
                />
              </Link>
            );
          })}
        </div>
      </div>
    </DashboardWidgetFrame>
  );
}
