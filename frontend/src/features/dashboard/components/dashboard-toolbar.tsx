import { CheckIcon, ClockIcon, PlusIcon, RotateCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  DASHBOARD_RANGES,
  DASHBOARD_WIDGET_META,
  type DashboardRange,
  type DashboardWidgetId,
} from '@/features/dashboard/types/schema';
import { DASHBOARD_RANGE_LABELS } from '@/features/dashboard/utils/dashboard-formatters';
import { cn } from '@/lib/utils';

export interface DashboardToolbarProps {
  readonly range: DashboardRange;
  readonly hiddenIds: readonly DashboardWidgetId[];
  readonly isRefreshing: boolean;
  readonly isDisabled: boolean;
  readonly manageOpen: boolean;
  readonly onManageOpenChange: (open: boolean) => void;
  readonly onRangeChange: (nextRange: DashboardRange) => void;
  readonly onToggleWidget: (widgetId: DashboardWidgetId, visible: boolean) => void;
  readonly onRefresh: () => void;
}

export function DashboardToolbar({
  range,
  hiddenIds,
  isRefreshing,
  isDisabled,
  manageOpen,
  onManageOpenChange,
  onRangeChange,
  onToggleWidget,
  onRefresh,
}: DashboardToolbarProps) {
  const hiddenSet = new Set<DashboardWidgetId>(hiddenIds);
  const hiddenWidgets = DASHBOARD_WIDGET_META.filter((widget) => hiddenSet.has(widget.id));

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isDisabled}
            className="hidden min-h-11 cursor-pointer gap-2 disabled:pointer-events-auto disabled:cursor-not-allowed md:inline-flex lg:min-h-9"
          >
            <ClockIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>{DASHBOARD_RANGE_LABELS[range]}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {DASHBOARD_RANGES.map((option) => (
            <DropdownMenuItem
              key={option}
              onSelect={() => onRangeChange(option)}
              className="cursor-pointer justify-between"
            >
              <span>{DASHBOARD_RANGE_LABELS[option]}</span>
              {option === range ? (
                <CheckIcon className="size-4 text-primary" aria-hidden="true" />
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu open={manageOpen} onOpenChange={onManageOpenChange}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={isDisabled}
            aria-label="Tambah widget dashboard"
            title="Tambah widget"
            className="hidden size-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed md:inline-flex lg:size-9"
          >
            <PlusIcon className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {hiddenWidgets.length === 0 ? (
            <DropdownMenuItem disabled className="text-muted-foreground">
              Semua widget sudah tampil
            </DropdownMenuItem>
          ) : (
            hiddenWidgets.map((widget) => (
              <DropdownMenuItem
                key={widget.id}
                onSelect={() => onToggleWidget(widget.id, true)}
                className="cursor-pointer"
              >
                {widget.label}
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        disabled={isDisabled || isRefreshing}
        aria-label="Muat ulang data dashboard"
        title="Muat ulang"
        onClick={onRefresh}
        className="size-11 cursor-pointer disabled:pointer-events-auto disabled:cursor-not-allowed lg:size-9"
      >
        <RotateCwIcon
          className={cn('size-4', isRefreshing && 'animate-spin motion-reduce:animate-none')}
          aria-hidden="true"
        />
      </Button>
    </div>
  );
}
