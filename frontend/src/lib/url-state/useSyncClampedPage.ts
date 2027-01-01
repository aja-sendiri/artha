import { useEffect } from 'react';
import { clampPage, resolveClampedPageToSync } from '@/lib/url-state/pagination';

export interface UseSyncClampedPageOptions {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly ready: boolean;
  readonly maxOffset?: number;
  readonly onSyncPage: (nextPage: number) => void;
}

export function useSyncClampedPage({
  page,
  limit,
  total,
  ready,
  maxOffset,
  onSyncPage,
}: UseSyncClampedPageOptions): number {
  const safePage = clampPage(page, limit, total, maxOffset);

  useEffect(() => {
    const nextPage = resolveClampedPageToSync({
      page,
      limit,
      total,
      ready,
      maxOffset,
    });
    if (nextPage !== null) {
      onSyncPage(nextPage);
    }
  }, [limit, maxOffset, onSyncPage, page, ready, total]);

  return safePage;
}
