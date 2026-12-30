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

export const INVENTORY_TABS = ['products', 'contacts'] as const;
export type InventoryTab = (typeof INVENTORY_TABS)[number];
export type InventoryPageLimit = (typeof STANDARD_PAGE_LIMITS)[number];

export const inventoryUrlParsers = {
  tab: createEnumFilterParser(INVENTORY_TABS, 'products'),
  q: searchQueryParser,
  page: pageParser,
  limit: createLimitParser(STANDARD_PAGE_LIMITS, DEFAULT_LIMIT),
};

export interface UseInventoryUrlStateResult {
  readonly tab: InventoryTab;
  readonly productSearch: string;
  readonly productPage: number;
  readonly productLimit: InventoryPageLimit;
  readonly setTab: (nextTab: InventoryTab) => void;
  readonly setProductSearch: (nextQuery: string, immediate?: boolean) => void;
  readonly setProductPage: (nextPage: number) => void;
  readonly setProductLimit: (nextLimit: InventoryPageLimit) => void;
  readonly clearProductSearch: () => void;
}

export function useInventoryUrlState(): UseInventoryUrlStateResult {
  const {
    state,
    setStates,
    setSearch: setProductSearch,
    setPage: setProductPage,
    setLimit: setProductLimit,
  } = useListQueryState(inventoryUrlParsers);

  const tab: InventoryTab = state.tab;
  const productSearch = tab === 'products' ? state.q : '';
  const productPage = tab === 'products' ? state.page : DEFAULT_PAGE;
  const productLimit: InventoryPageLimit = tab === 'products' ? state.limit : DEFAULT_LIMIT;

  const setTab = useCallback(
    (nextTab: InventoryTab) => {
      void setStates(
        nextTab === 'contacts'
          ? { tab: nextTab, q: '', page: DEFAULT_PAGE, limit: DEFAULT_LIMIT }
          : { tab: nextTab, page: DEFAULT_PAGE },
        {
          history: 'replace',
          shallow: true,
        },
      );
    },
    [setStates],
  );

  const clearProductSearch = useCallback(() => {
    setProductSearch('', true);
  }, [setProductSearch]);

  return {
    tab,
    productSearch,
    productPage,
    productLimit,
    setTab,
    setProductSearch,
    setProductPage,
    setProductLimit,
    clearProductSearch,
  };
}
