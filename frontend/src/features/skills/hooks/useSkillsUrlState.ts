import { useCallback } from 'react';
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
import type { SkillStatusFilter } from '@/features/skills/utils/skill-filters';

const SKILL_STATUS_VALUES = ['all', 'enabled', 'disabled'] as const;
export type SkillsPageLimit = (typeof STANDARD_PAGE_LIMITS)[number];

export const skillsUrlParsers = {
  q: searchQueryParser,
  status: createEnumFilterParser(SKILL_STATUS_VALUES, 'all'),
  page: pageParser,
  limit: createLimitParser(STANDARD_PAGE_LIMITS, DEFAULT_LIMIT),
};

export interface UseSkillsUrlStateResult {
  readonly searchQuery: string;
  readonly statusFilter: SkillStatusFilter;
  readonly page: number;
  readonly limit: SkillsPageLimit;
  readonly hasActiveFilter: boolean;
  readonly setSearchQuery: (nextQuery: string, immediate?: boolean) => void;
  readonly setStatusFilter: (nextStatus: SkillStatusFilter) => void;
  readonly setPage: (nextPage: number) => void;
  readonly setLimit: (nextLimit: SkillsPageLimit) => void;
  readonly resetFilters: () => void;
}

export function useSkillsUrlState(): UseSkillsUrlStateResult {
  const { state, setSearch, setPage, setLimit, setFilters } = useListQueryState(skillsUrlParsers);

  const searchQuery = state.q;
  const statusFilter: SkillStatusFilter = state.status;
  const page = state.page;
  const limit: SkillsPageLimit = state.limit;
  const hasActiveFilter = statusFilter !== 'all' || searchQuery.trim() !== '';

  const setStatusFilter = useCallback(
    (nextStatus: SkillStatusFilter) => {
      setFilters({ status: nextStatus });
    },
    [setFilters],
  );

  const handleLimitChange = useCallback(
    (nextLimit: SkillsPageLimit) => {
      setLimit(nextLimit);
    },
    [setLimit],
  );

  const resetFilters = useCallback(() => {
    setFilters({ q: '', status: 'all', page: DEFAULT_PAGE });
  }, [setFilters]);

  return {
    searchQuery,
    statusFilter,
    page,
    limit,
    hasActiveFilter,
    setSearchQuery: setSearch,
    setStatusFilter,
    setPage,
    setLimit: handleLimitChange,
    resetFilters,
  };
}
