import { useCallback } from 'react';
import {
  SCHEDULED_TASK_STATUSES,
  type ScheduledTaskStatus,
} from '@/features/scheduled-tasks/types/schema';
import {
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  STANDARD_PAGE_LIMITS,
  createEnumFilterParser,
  createLimitParser,
  pageParser,
  searchQueryParser,
  useListQueryState,
} from '@/lib/url-state';

export const SCHEDULED_TASK_FILTER_VALUES = ['all', ...SCHEDULED_TASK_STATUSES] as const;
export type ScheduledTaskFilterValue = 'all' | ScheduledTaskStatus;
export type ScheduledTasksPageLimit = (typeof STANDARD_PAGE_LIMITS)[number];

export const scheduledTasksStatusParser = createEnumFilterParser(
  SCHEDULED_TASK_FILTER_VALUES,
  'all',
);

export const scheduledTasksUrlParsers = {
  status: scheduledTasksStatusParser,
  q: searchQueryParser,
  page: pageParser,
  limit: createLimitParser(STANDARD_PAGE_LIMITS, DEFAULT_LIMIT),
};

export function useScheduledTasksUrlState() {
  const { state, setSearch, setPage, setLimit, setFilters } = useListQueryState(
    scheduledTasksUrlParsers,
  );

  const setStatusFilter = useCallback(
    (next: ScheduledTaskFilterValue) => {
      setFilters({ status: next });
    },
    [setFilters],
  );

  const handleLimitChange = useCallback(
    (nextLimit: ScheduledTasksPageLimit) => {
      setLimit(nextLimit);
    },
    [setLimit],
  );

  const resetFilters = useCallback(() => {
    setFilters({ status: 'all', q: '', page: DEFAULT_PAGE });
  }, [setFilters]);

  return {
    statusFilter: state.status as ScheduledTaskFilterValue,
    searchQuery: state.q,
    page: state.page,
    limit: state.limit as ScheduledTasksPageLimit,
    hasActiveFilter: state.status !== 'all' || state.q.trim() !== '',
    setStatusFilter,
    setSearchQuery: setSearch,
    setPage,
    setLimit: handleLimitChange,
    resetFilters,
  };
}
