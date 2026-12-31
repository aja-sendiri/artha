import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DEFAULT_PAGINATION_MAX_OFFSET,
  STANDARD_PAGE_LIMITS,
  computeMaxReachablePage,
  computePageRange,
  computeTotalPages,
} from '@/lib/url-state';

export interface ListPaginationProps<TLimit extends number = number> {
  readonly total: number;
  readonly page: number;
  readonly limit: TLimit;
  readonly limits?: readonly TLimit[];
  readonly itemLabel?: string;
  readonly ariaLabel?: string;
  readonly limitAriaLabel?: string;
  readonly hideWhenSinglePage?: boolean;
  readonly isBusy?: boolean;
  readonly maxOffset?: number;
  readonly onPageChange: (nextPage: number) => void;
  readonly onLimitChange?: (nextLimit: TLimit) => void;
}

const NUMBER_FORMATTER = new Intl.NumberFormat('id-ID');

export function ListPagination<TLimit extends number = number>({
  total,
  page,
  limit,
  limits,
  itemLabel = 'data',
  ariaLabel = 'Navigasi halaman',
  limitAriaLabel,
  hideWhenSinglePage = true,
  isBusy = false,
  maxOffset = DEFAULT_PAGINATION_MAX_OFFSET,
  onPageChange,
  onLimitChange,
}: ListPaginationProps<TLimit>) {
  const resolvedLimits: readonly number[] = limits ?? STANDARD_PAGE_LIMITS;
  const minLimit = resolvedLimits[0] ?? limit;
  if (total <= 0 || (hideWhenSinglePage && total <= minLimit)) {
    return null;
  }

  const range = computePageRange(total, page, limit);
  if (range === null) {
    return null;
  }

  const totalPages = computeTotalPages(total, limit);
  const maxReachablePage = computeMaxReachablePage(total, limit, maxOffset);
  const canGoPrevious = page > 1 && !isBusy;
  const canGoNext = page < maxReachablePage && !isBusy;

  function handleLimitChange(rawValue: string): void {
    if (onLimitChange === undefined) {
      return;
    }
    const parsed = Number.parseInt(rawValue, 10);
    if (limits !== undefined) {
      const matched = limits.find((item) => item === parsed);
      if (matched !== undefined) {
        onLimitChange(matched);
      }
      return;
    }
    const matchedDefault = STANDARD_PAGE_LIMITS.find((item) => item === parsed);
    if (matchedDefault !== undefined) {
      onLimitChange(matchedDefault as TLimit);
    }
  }

  return (
    <nav
      aria-label={ariaLabel}
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm text-card-foreground lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground tabular-nums sm:text-sm">
          Menampilkan{' '}
          <span className="font-medium whitespace-nowrap text-foreground">
            {NUMBER_FORMATTER.format(range.start)}-{NUMBER_FORMATTER.format(range.end)}
          </span>{' '}
          dari{' '}
          <span className="font-medium whitespace-nowrap text-foreground">
            {NUMBER_FORMATTER.format(total)}
          </span>{' '}
          {itemLabel}
        </p>

        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums lg:hidden">
          {NUMBER_FORMATTER.format(page)}/{NUMBER_FORMATTER.format(totalPages)}
        </span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 lg:justify-end">
        <div className="flex items-center gap-2 sm:gap-3">
          {onLimitChange !== undefined ? (
            <Select value={String(limit)} onValueChange={handleLimitChange} disabled={isBusy}>
              <SelectTrigger
                aria-label={limitAriaLabel ?? `Jumlah ${itemLabel} per halaman`}
                className="min-h-11 w-full bg-background data-[size=default]:h-11 sm:min-h-9 sm:w-44 sm:data-[size=default]:h-9"
              >
                <SelectValue>{limit} per halaman</SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="end">
                {resolvedLimits.map((option) => (
                  <SelectItem
                    key={option}
                    value={String(option)}
                    className="min-h-10 sm:min-h-8"
                  >
                    {option} per halaman
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          <span className="hidden text-xs whitespace-nowrap text-muted-foreground tabular-nums lg:inline sm:text-sm">
            Halaman{' '}
            <span className="font-medium text-foreground">{NUMBER_FORMATTER.format(page)}</span>{' '}
            dari{' '}
            <span className="font-medium text-foreground">
              {NUMBER_FORMATTER.format(totalPages)}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canGoPrevious}
            onClick={() => onPageChange(page - 1)}
            aria-label="Halaman sebelumnya"
            className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
          >
            <ChevronLeftIcon data-icon="inline-start" />
            Sebelumnya
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canGoNext}
            onClick={() => onPageChange(page + 1)}
            aria-label="Halaman berikutnya"
            className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
          >
            Berikutnya
            <ChevronRightIcon data-icon="inline-end" />
          </Button>
        </div>
      </div>
    </nav>
  );
}
