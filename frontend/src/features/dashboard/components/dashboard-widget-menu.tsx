import {
  CalendarIcon,
  CheckIcon,
  LineChartIcon,
  MoreHorizontalIcon,
  RefreshCwIcon,
  Trash2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DASHBOARD_RANGES, type DashboardRange } from '@/features/dashboard/types/schema';
import { DASHBOARD_RANGE_LABELS } from '@/features/dashboard/utils/dashboard-formatters';
import { cn } from '@/lib/utils';

export interface DashboardWidgetMenuProps {
  readonly label: string;
  readonly range?: DashboardRange | undefined;
  readonly onRangeChange?: ((nextRange: DashboardRange) => void) | undefined;
  readonly onOpenDetail?: (() => void) | undefined;
  readonly onRefresh?: (() => void) | undefined;
  readonly onHideWidget?: (() => void) | undefined;
  readonly alwaysVisible?: boolean | undefined;
}

export function DashboardWidgetMenu({
  label,
  range,
  onRangeChange,
  onOpenDetail,
  onRefresh,
  onHideWidget,
  alwaysVisible = false,
}: DashboardWidgetMenuProps) {
  const hasRangeSubmenu = range !== undefined && onRangeChange !== undefined;
  if (
    onOpenDetail === undefined &&
    onRefresh === undefined &&
    !hasRangeSubmenu &&
    onHideWidget === undefined
  ) {
    return null;
  }

  const hasTopActions = onOpenDetail !== undefined || onRefresh !== undefined || hasRangeSubmenu;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Opsi untuk ${label}`}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          className={cn(
            'dashboard-no-drag shrink-0 cursor-pointer text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 motion-reduce:transition-none',
            alwaysVisible
              ? 'size-11 opacity-100 md:size-7'
              : 'size-11 opacity-100 md:size-7 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/widget:opacity-100 [@media(hover:hover)]:group-focus-within/widget:opacity-100',
          )}
        >
          <MoreHorizontalIcon className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="dashboard-no-drag w-52"
        onClick={(event) => event.stopPropagation()}
      >
        {onOpenDetail !== undefined ? (
          <DropdownMenuItem onSelect={onOpenDetail} className="cursor-pointer gap-2">
            <LineChartIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>Lihat detail</span>
          </DropdownMenuItem>
        ) : null}
        {onRefresh !== undefined ? (
          <DropdownMenuItem onSelect={onRefresh} className="cursor-pointer gap-2">
            <RefreshCwIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>Muat ulang</span>
          </DropdownMenuItem>
        ) : null}
        {hasRangeSubmenu ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="cursor-pointer gap-2">
              <CalendarIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{DASHBOARD_RANGE_LABELS[range]}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="dashboard-no-drag w-44">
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
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        {onHideWidget !== undefined && hasTopActions ? <DropdownMenuSeparator /> : null}
        {onHideWidget !== undefined ? (
          <DropdownMenuItem
            onSelect={onHideWidget}
            variant="destructive"
            className="cursor-pointer gap-2"
          >
            <Trash2Icon className="size-4" aria-hidden="true" />
            <span>Hapus</span>
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
