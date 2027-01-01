import { SearchIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  BUG_REPORT_STATUS_FILTER_OPTIONS,
  type BugReportStatusFilter,
} from '@/features/bug-report/utils/bug-report-filters';

export interface BugReportListFilterProps {
  readonly searchQuery: string;
  readonly onSearchQueryChange: (value: string) => void;
  readonly statusFilter: BugReportStatusFilter;
  readonly onStatusFilterChange: (value: BugReportStatusFilter) => void;
  readonly onResetFilters: () => void;
}

export function BugReportListFilter({
  searchQuery,
  onSearchQueryChange,
  statusFilter,
  onStatusFilterChange,
  onResetFilters,
}: BugReportListFilterProps) {
  const hasActiveFilter = statusFilter !== 'all' || searchQuery.trim() !== '';

  function handleStatusChange(value: string): void {
    const matched = BUG_REPORT_STATUS_FILTER_OPTIONS.find((option) => option.value === value);
    if (matched !== undefined) {
      onStatusFilterChange(matched.value);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id="bug-report-search"
          type="search"
          value={searchQuery}
          onChange={(event) => onSearchQueryChange(event.target.value)}
          placeholder="Cari kode, judul, atau deskripsi laporan..."
          aria-label="Cari laporan bug"
          className="min-h-11 cursor-text pr-11 pl-9 sm:min-h-9 sm:pr-9"
        />
        {searchQuery !== '' && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onSearchQueryChange('')}
            aria-label="Hapus pencarian laporan bug"
            className="absolute top-1/2 right-0 size-11 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground sm:right-1 sm:size-7"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="flex min-w-0 items-center gap-2">
        <Select value={statusFilter} onValueChange={handleStatusChange}>
          <SelectTrigger
            aria-label="Filter status laporan bug"
            className="min-h-11 min-w-0 flex-1 bg-background data-[size=default]:h-11 sm:min-h-9 sm:w-52 sm:flex-none sm:data-[size=default]:h-9"
          >
            <SelectValue placeholder="Semua status" />
          </SelectTrigger>
          <SelectContent position="popper" align="end">
            {BUG_REPORT_STATUS_FILTER_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value} className="min-h-10 sm:min-h-8">
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasActiveFilter && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetFilters}
            aria-label="Reset filter"
            className="min-h-11 min-w-11 shrink-0 cursor-pointer px-2.5 text-muted-foreground hover:text-foreground sm:min-h-9 sm:min-w-0"
          >
            <XIcon className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </Button>
        )}
      </div>
    </div>
  );
}
