import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api-client';

export type LoadInventory<T> = (workspaceId: string, signal: AbortSignal) => Promise<T[]>;

interface InventoryListState<T> {
  readonly workspaceId: string;
  readonly load: LoadInventory<T>;
  readonly items: readonly T[] | null;
  readonly error: string | null;
  readonly isLoading: boolean;
}

export function useInventoryList<T>(workspaceId: string, load: LoadInventory<T>) {
  const [state, setState] = useState<InventoryListState<T>>({
    workspaceId,
    load,
    items: null,
    error: null,
    isLoading: true,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(workspaceId, controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) {
          setState({ workspaceId, load, items: next, error: null, isLoading: false });
        }
      },
      (err: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            workspaceId,
            load,
            items: null,
            error: err instanceof ApiError ? err.message : 'Data gagal dimuat.',
            isLoading: false,
          });
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId, load, attempt]);

  const reload = useCallback(() => {
    setState((current) => ({ ...current, error: null, isLoading: true }));
    setAttempt((current) => current + 1);
  }, []);

  const isCurrent = state.workspaceId === workspaceId && state.load === load;
  return {
    items: isCurrent ? state.items : null,
    isLoading: isCurrent ? state.isLoading : true,
    error: isCurrent ? state.error : null,
    reload,
  };
}
