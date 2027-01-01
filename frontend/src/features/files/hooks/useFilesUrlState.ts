import { useCallback } from 'react';
import { DEFAULT_PAGE, useListQueryState } from '@/lib/url-state';
import {
  DEFAULT_FILES_LIMIT,
  DEFAULT_FILES_STATUS,
  DEFAULT_FILES_TYPE,
  buildFilesResetPatch,
  clampFilesPage,
  computeFilesOffset,
  filesListParsers,
  type FilesStatusFilter,
  type FilesTypeFilter,
  type FilesUrlLimit,
} from '@/features/files/hooks/files-url-state';

export interface UseFilesUrlStateResult {
  readonly q: string;
  readonly type: FilesTypeFilter;
  readonly status: FilesStatusFilter;
  readonly page: number;
  readonly limit: FilesUrlLimit;
  readonly offset: number;
  readonly hasActiveFilters: boolean;
  readonly setSearchQuery: (nextQuery: string, immediate?: boolean) => void;
  readonly setType: (nextType: FilesTypeFilter) => void;
  readonly setStatus: (nextStatus: FilesStatusFilter) => void;
  readonly setPage: (nextPage: number) => void;
  readonly setLimit: (nextLimit: FilesUrlLimit) => void;
  readonly resetFilters: () => void;
}

export function useFilesUrlState(): UseFilesUrlStateResult {
  const { state, setStates, setSearch, setLimit, setFilters } =
    useListQueryState(filesListParsers);

  const q = state.q ?? '';
  const type: FilesTypeFilter = state.type ?? DEFAULT_FILES_TYPE;
  const status: FilesStatusFilter = state.status ?? DEFAULT_FILES_STATUS;
  const limit: FilesUrlLimit = state.limit ?? DEFAULT_FILES_LIMIT;
  const page = clampFilesPage(state.page ?? DEFAULT_PAGE, limit);
  const offset = computeFilesOffset(page, limit);
  const hasActiveFilters =
    q.trim() !== '' || type !== DEFAULT_FILES_TYPE || status !== DEFAULT_FILES_STATUS;

  const setType = useCallback(
    (nextType: FilesTypeFilter) => {
      setFilters({ type: nextType });
    },
    [setFilters],
  );

  const setStatus = useCallback(
    (nextStatus: FilesStatusFilter) => {
      setFilters({ status: nextStatus });
    },
    [setFilters],
  );

  const handleLimitChange = useCallback(
    (nextLimit: FilesUrlLimit) => {
      setLimit(nextLimit);
    },
    [setLimit],
  );

  const setPage = useCallback(
    (nextPage: number) => {
      const clamped = clampFilesPage(nextPage, limit);
      void setStates({ page: clamped }, { history: 'replace', shallow: true });
    },
    [limit, setStates],
  );

  const resetFilters = useCallback(() => {
    void setStates(buildFilesResetPatch(), { history: 'replace', shallow: true });
  }, [setStates]);

  return {
    q,
    type,
    status,
    page,
    limit,
    offset,
    hasActiveFilters,
    setSearchQuery: setSearch,
    setType,
    setStatus,
    setPage,
    setLimit: handleLimitChange,
    resetFilters,
  };
}
