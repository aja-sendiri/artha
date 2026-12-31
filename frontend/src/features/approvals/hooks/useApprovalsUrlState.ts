import { useCallback, useMemo } from 'react';
import { useQueryState } from 'nuqs';
import { useOptimisticSearchParams } from 'nuqs/adapters/react-router/v8';
import { normalizeUuidParam, useListQueryState } from '@/lib/url-state';
import type { ApprovalActionTypeFilter } from '@/features/approvals/components/approval-toolbar';
import type { ApprovalTab } from '@/features/approvals/types/schema';
import {
  approvalsDraftParser,
  approvalsListParsers,
  buildResetFiltersPatch,
  clampApprovalsPage,
  computeApprovalsOffset,
  resolveDraftParamState,
  type ApprovalsListQueryInput,
  type ApprovalsUrlLimit,
  type DraftParamState,
} from '@/features/approvals/hooks/approvals-url-state';

export interface UseApprovalsUrlStateResult {
  readonly status: ApprovalTab;
  readonly type: ApprovalActionTypeFilter;
  readonly q: string;
  readonly page: number;
  readonly limit: ApprovalsUrlLimit;
  readonly offset: number;
  readonly listQuery: ApprovalsListQueryInput;
  readonly draftState: DraftParamState;
  readonly setStatus: (nextStatus: ApprovalTab) => void;
  readonly setType: (nextType: ApprovalActionTypeFilter) => void;
  readonly setSearchQuery: (nextQuery: string, immediate?: boolean) => void;
  readonly setPage: (nextPage: number) => void;
  readonly setLimit: (nextLimit: ApprovalsUrlLimit) => void;
  readonly resetFilters: () => void;
  readonly openDraft: (id: string) => void;
  readonly closeDraft: () => void;
}

export function useApprovalsUrlState(): UseApprovalsUrlStateResult {
  const {
    state: listState,
    setStates: setListState,
    setSearch: setSearchQuery,
    setLimit,
    setFilters,
  } = useListQueryState(approvalsListParsers);
  const [draftId, setDraftId] = useQueryState('draft', approvalsDraftParser);
  const optimisticSearchParams = useOptimisticSearchParams();
  const rawDraftParam = optimisticSearchParams.get('draft');

  const safePage = clampApprovalsPage(listState.page, listState.limit);
  const offset = computeApprovalsOffset(listState.page, listState.limit);

  const listQuery = useMemo<ApprovalsListQueryInput>(
    () => ({
      status: listState.status,
      actionType: listState.type,
      searchQuery: listState.q,
      limit: listState.limit,
      offset,
    }),
    [listState.limit, listState.q, listState.status, listState.type, offset],
  );

  const draftState = useMemo<DraftParamState>(
    () => resolveDraftParamState(draftId, rawDraftParam),
    [draftId, rawDraftParam],
  );

  const setStatus = useCallback(
    (nextStatus: ApprovalTab) => {
      setFilters({ status: nextStatus });
    },
    [setFilters],
  );

  const setType = useCallback(
    (nextType: ApprovalActionTypeFilter) => {
      setFilters({ type: nextType });
    },
    [setFilters],
  );

  const setPage = useCallback(
    (nextPage: number) => {
      const clamped = clampApprovalsPage(nextPage, listState.limit);
      void setListState(
        { page: clamped },
        {
          history: 'replace',
          shallow: true,
        },
      );
    },
    [listState.limit, setListState],
  );

  const resetFilters = useCallback(() => {
    void setListState(buildResetFiltersPatch(), {
      history: 'replace',
      shallow: true,
    });
  }, [setListState]);

  const openDraft = useCallback(
    (id: string) => {
      const normalized = normalizeUuidParam(id);
      if (normalized === null) {
        void setDraftId(null, { history: 'replace', shallow: true });
        return;
      }
      void setDraftId(normalized, { history: 'push', shallow: true });
    },
    [setDraftId],
  );

  const closeDraft = useCallback(() => {
    void setDraftId(null, { history: 'replace', shallow: true });
  }, [setDraftId]);

  return {
    status: listState.status,
    type: listState.type,
    q: listState.q,
    page: safePage,
    limit: listState.limit,
    offset,
    listQuery,
    draftState,
    setStatus,
    setType,
    setSearchQuery,
    setPage,
    setLimit,
    resetFilters,
    openDraft,
    closeDraft,
  };
}
