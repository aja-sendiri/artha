import { useCallback, useEffect, useState } from 'react';
import { getAuditLogs } from '@/features/settings/api/audit-logs-api';
import type { AuditLogs } from '@/features/settings/types/schema';
import { ApiError } from '@/lib/api-client';

const PAGE_SIZE = 20;
const MAX_LIMIT = 100;

export interface UseAuditLogsResult {
  readonly items: AuditLogs['items'] | null;
  readonly error: string | null;
  readonly loadingMore: boolean;
  readonly canLoadMore: boolean;
  readonly retry: () => void;
  readonly loadMore: () => void;
}

export function useAuditLogs(workspaceId: string): UseAuditLogsResult {
  const [items, setItems] = useState<AuditLogs['items'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [loadedLimit, setLoadedLimit] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getAuditLogs(workspaceId, limit, controller.signal).then(
      (data) => {
        setItems(data.items);
        setLoadedLimit(limit);
      },
      (err: unknown) => {
        if (!controller.signal.aborted) {
          setError(err instanceof ApiError ? err.message : 'Riwayat gagal dimuat.');
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId, limit, attempt]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((current) => current + 1);
  }, []);

  const loadMore = useCallback(() => {
    setLimit((current) => Math.min(MAX_LIMIT, current + PAGE_SIZE));
  }, []);

  return {
    items,
    error,
    loadingMore: loadedLimit !== limit,
    canLoadMore: items !== null && items.length >= limit && limit < MAX_LIMIT,
    retry,
    loadMore,
  };
}
