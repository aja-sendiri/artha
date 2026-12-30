import { useCallback, useEffect, useState } from 'react';
import { getAuditLogs } from '@/features/settings/api/audit-logs-api';
import type { AuditLogs } from '@/features/settings/types/schema';
import { ApiError } from '@/lib/api-client';

const MAX_LIMIT = 100;

export interface UseAuditLogsResult {
  readonly items: AuditLogs['items'] | null;
  readonly error: string | null;
  readonly retry: () => void;
}

export function useAuditLogs(workspaceId: string): UseAuditLogsResult {
  const [items, setItems] = useState<AuditLogs['items'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getAuditLogs(workspaceId, MAX_LIMIT, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setItems(data.items);
          setError(null);
        }
      },
      (err: unknown) => {
        if (!controller.signal.aborted) {
          setError(err instanceof ApiError ? err.message : 'Riwayat gagal dimuat.');
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  const retry = useCallback(() => {
    setItems(null);
    setError(null);
    setAttempt((current) => current + 1);
  }, []);

  return { items, error, retry };
}
