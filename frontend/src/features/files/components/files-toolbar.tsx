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
  FILES_STATUS_FILTERS,
  type FilesStatusFilter,
} from '@/features/files/hooks/files-url-state';
import { getFileStatusBadgeConfig } from '@/features/files/utils/files-formatters';

export interface FilesToolbarProps {
  readonly searchQuery: string;
  readonly onSearchQueryChange: (value: string, immediate?: boolean) => void;
  readonly statusFilter: FilesStatusFilter;
  readonly onStatusFilterChange: (value: FilesStatusFilter) => void;
  readonly hasActiveFilters: boolean;
  readonly onResetFilters: () => void;
}

const STATUS_OPTIONS: ReadonlyArray<{
  readonly value: FilesStatusFilter;
  readonly label: string;
}> = FILES_STATUS_FILTERS.map((value) => ({
  value,
  label: value === 'all' ? 'Semua status' : getFileStatusBadgeConfig(value).label,
}));

export function FilesToolbar({
  searchQuery,
  onSearchQueryChange,
  statusFilter,
  onStatusFilterChange,
  hasActiveFilters,
  onResetFilters,
}: FilesToolbarProps) {
  const selectedStatusLabel =
    STATUS_OPTIONS.find((option) => option.value === statusFilter)?.label ?? 'Semua status';

  function handleStatusChange(nextValue: string): void {
    const matched = STATUS_OPTIONS.find((option) => option.value === nextValue);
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
          type="search"
          value={searchQuery}
          onChange={(event) => onSearchQueryChange(event.target.value)}
          placeholder="Cari nama file..."
          aria-label="Cari nama file"
          className="min-h-11 cursor-text pr-11 pl-9 sm:min-h-9 sm:pr-9"
        />
        {searchQuery !== '' && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onSearchQueryChange('', true)}
            aria-label="Hapus pencarian file"
            className="absolute top-1/2 right-0 size-11 -translate-y-1/2 cursor-pointer sm:right-1 sm:size-7"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2 min-w-0 sm:shrink-0">
        <Select value={statusFilter} onValueChange={handleStatusChange}>
          <SelectTrigger
            aria-label="Filter status pemrosesan"
            className="min-h-11 min-w-0 flex-1 bg-background data-[size=default]:h-11 sm:min-h-9 sm:w-48 sm:flex-none sm:data-[size=default]:h-9"
          >
            <SelectValue placeholder="Semua status">{selectedStatusLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent position="popper" align="end">
            {STATUS_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value} className="min-h-10 sm:min-h-8">
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onResetFilters}
            aria-label="Reset filter"
            title="Reset filter"
            className="inline-flex size-11 shrink-0 cursor-pointer rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground sm:size-9"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}
