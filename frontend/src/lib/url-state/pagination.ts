import { ALLOWED_PAGE_LIMITS, DEFAULT_PAGE } from '@/lib/url-state/parsers';

export const STANDARD_PAGE_LIMITS = ALLOWED_PAGE_LIMITS;
export const DEFAULT_PAGINATION_MAX_OFFSET = 10_000;

export function computeTotalPages(total: number, limit: number): number {
  if (total <= 0 || limit <= 0) {
    return 0;
  }
  return Math.ceil(total / limit);
}

export function computeMaxReachablePage(
  total: number,
  limit: number,
  maxOffset = DEFAULT_PAGINATION_MAX_OFFSET,
): number {
  const totalPages = computeTotalPages(total, limit);
  if (totalPages === 0) {
    return 0;
  }
  const offsetCapPage = Math.floor(maxOffset / limit) + 1;
  return Math.min(totalPages, offsetCapPage);
}

export function clampPage(
  page: number,
  limit: number,
  total?: number,
  maxOffset = DEFAULT_PAGINATION_MAX_OFFSET,
): number {
  const normalized = Number.isFinite(page) ? Math.max(DEFAULT_PAGE, Math.trunc(page)) : DEFAULT_PAGE;
  if (total === undefined) {
    const offsetCapPage = limit > 0 ? Math.floor(maxOffset / limit) + 1 : DEFAULT_PAGE;
    return Math.min(normalized, offsetCapPage);
  }
  const maxPage = computeMaxReachablePage(total, limit, maxOffset);
  if (maxPage === 0) {
    return DEFAULT_PAGE;
  }
  return Math.min(normalized, maxPage);
}

export function resolveClampedPageToSync(params: {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly ready: boolean;
  readonly maxOffset?: number;
}): number | null {
  if (!params.ready) {
    return null;
  }
  const safePage = clampPage(params.page, params.limit, params.total, params.maxOffset);
  return params.page !== safePage ? safePage : null;
}

export function computePageRange(
  total: number,
  page: number,
  limit: number,
): { readonly start: number; readonly end: number } | null {
  if (total <= 0 || limit <= 0) {
    return null;
  }
  const offset = Math.max(0, (Math.trunc(page) - 1) * limit);
  if (offset >= total) {
    return null;
  }
  return {
    start: offset + 1,
    end: Math.min(offset + limit, total),
  };
}

export function slicePageItems<T>(
  items: readonly T[],
  page: number,
  limit: number,
): readonly T[] {
  if (items.length === 0 || limit <= 0) {
    return [];
  }
  const safePage = clampPage(page, limit, items.length);
  const start = (safePage - 1) * limit;
  return items.slice(start, start + limit);
}
