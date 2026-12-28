import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api-client';

export type LoadInventory<T> = (workspaceId: string, signal: AbortSignal) => Promise<T[]>;

export function useInventoryList<T>(workspaceId: string, load: LoadInventory<T>) {
  const [items, setItems] = useState<readonly T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(workspaceId, controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) {
          setItems(next);
          setError(null);
        }
      },
      (err: unknown) => {
        if (!controller.signal.aborted) {
          setError(err instanceof ApiError ? err.message : 'Data gagal dimuat.');
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId, load, attempt]);

  const reload = useCallback(() => setAttempt((current) => current + 1), []);

  return { items, error, reload };
}
