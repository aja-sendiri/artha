import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { createConversation } from '@/features/chat/api/createConversation';
import { deleteConversation as deleteConversationRequest } from '@/features/chat/api/deleteConversation';
import { getConversations } from '@/features/chat/api/getConversations';
import { pinConversation as pinConversationRequest } from '@/features/chat/api/pinConversation';
import { renameConversation as renameConversationRequest } from '@/features/chat/api/renameConversation';
import { filterConversationsByQuery, upsertConversation } from '@/features/chat/hooks/chat-state';
import type { ConversationResource } from '@/features/chat/types/schema';
import { ApiError } from '@/lib/api-client';

export interface UseChatConversationsResult {
  readonly conversations: readonly ConversationResource[];
  readonly filteredConversations: readonly ConversationResource[];
  readonly searchQuery: string;
  readonly setSearchQuery: (value: string) => void;
  readonly loading: boolean;
  readonly error: string | null;
  readonly refresh: () => Promise<void>;
  readonly createNew: (title: string | null) => Promise<ConversationResource>;
  readonly renameItem: (
    conversationId: string,
    title: string,
  ) => Promise<ConversationResource | null>;
  readonly pinItem: (
    conversationId: string,
    pinned: boolean,
  ) => Promise<ConversationResource | null>;
  readonly deleteItem: (conversationId: string) => Promise<boolean>;
  readonly upsertItem: (item: ConversationResource) => void;
  readonly updateTitle: (conversationId: string, title: string) => void;
}

export function resolvePinConversationError(error: unknown, pinned: boolean): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return pinned ? 'Gagal menyematkan percakapan.' : 'Gagal melepas sematan percakapan.';
}

export function resolveDeleteConversationError(error: unknown): string {
  if (error instanceof ApiError && error.status === 409) {
    return error.message.trim() !== ''
      ? error.message
      : 'Percakapan tidak dapat dihapus selama agen masih berjalan.';
  }
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return 'Gagal menghapus percakapan. Coba lagi beberapa saat.';
}

export async function createConversationWithGuard(params: {
  readonly originWorkspaceId: string;
  readonly title: string | null;
  readonly isStale: () => boolean;
  readonly create: typeof createConversation;
  readonly onCreated: (created: ConversationResource) => void;
}): Promise<ConversationResource> {
  const created = await params.create({
    title: params.title?.trim() || null,
    workspaceId: params.originWorkspaceId,
  });
  if (!params.isStale()) {
    params.onCreated(created);
  }
  return created;
}

export interface PinGuardParams {
  readonly originWorkspaceId: string;
  readonly conversationId: string;
  readonly pinned: boolean;
  readonly previousPinnedAt: string | null;
  readonly isStale: () => boolean;
  readonly pin: typeof pinConversationRequest;
  readonly onOptimistic: (conversationId: string, pinnedAt: string | null) => void;
  readonly onConfirmed: (updated: ConversationResource) => void;
  readonly onRollback: (conversationId: string, previousPinnedAt: string | null) => void;
  readonly onSuccess: (pinned: boolean) => void;
  readonly onError: (error: unknown, pinned: boolean) => void;
}

export async function pinConversationWithGuard(p: PinGuardParams): Promise<ConversationResource | null> {
  p.onOptimistic(p.conversationId, p.pinned ? new Date().toISOString() : null);
  try {
    const updated = await p.pin({ conversationId: p.conversationId, pinned: p.pinned, workspaceId: p.originWorkspaceId });
    if (p.isStale()) return null;
    p.onConfirmed(updated);
    p.onSuccess(p.pinned);
    return updated;
  } catch (error: unknown) {
    if (!p.isStale()) {
      p.onRollback(p.conversationId, p.previousPinnedAt);
      p.onError(error, p.pinned);
    }
    return null;
  }
}

export interface DeleteGuardParams {
  readonly originWorkspaceId: string;
  readonly conversationId: string;
  readonly isStale: () => boolean;
  readonly remove: typeof deleteConversationRequest;
  readonly onDeleted: (conversationId: string) => void;
  readonly onSuccess: () => void;
  readonly onError: (error: unknown) => void;
}

export async function deleteConversationWithGuard(p: DeleteGuardParams): Promise<boolean> {
  try {
    await p.remove({ conversationId: p.conversationId, workspaceId: p.originWorkspaceId });
    if (p.isStale()) return false;
    p.onDeleted(p.conversationId);
    p.onSuccess();
    return true;
  } catch (error: unknown) {
    if (p.isStale()) return false;
    p.onError(error);
    throw error;
  }
}

export function useChatConversations(
  activeWorkspaceId: string | null,
): UseChatConversationsResult {
  const [conversations, setConversations] = useState<readonly ConversationResource[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [prevWorkspaceId, setPrevWorkspaceId] = useState<string | null>(activeWorkspaceId);
  const abortRef = useRef<AbortController | null>(null);
  const conversationsRef = useRef<readonly ConversationResource[]>(conversations);
  const activeWorkspaceIdRef = useRef<string | null>(activeWorkspaceId);
  const workspaceEpochRef = useRef<number>(0);

  if (prevWorkspaceId !== activeWorkspaceId) {
    setPrevWorkspaceId(activeWorkspaceId);
    setConversations([]);
    setSearchQuery('');
    setError(null);
    setLoading(true);
  }

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    if (activeWorkspaceIdRef.current !== activeWorkspaceId) {
      activeWorkspaceIdRef.current = activeWorkspaceId;
      workspaceEpochRef.current += 1;
    }

    if (abortRef.current !== null) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    if (activeWorkspaceId === null) {
      return;
    }

    const originWorkspaceId = activeWorkspaceId;
    const originEpoch = workspaceEpochRef.current;
    const isStale = () =>
      activeWorkspaceIdRef.current !== originWorkspaceId ||
      workspaceEpochRef.current !== originEpoch;

    const controller = new AbortController();
    abortRef.current = controller;

    void getConversations({
      limit: 50,
      workspaceId: originWorkspaceId,
      signal: controller.signal,
    })
      .then((response) => {
        if (!controller.signal.aborted && !isStale()) {
          setConversations(response.items);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          isStale() ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        setError(
          err instanceof Error ? err.message : 'Gagal memuat riwayat percakapan.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted && !isStale()) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [activeWorkspaceId, refreshTick]);

  const refresh = useCallback(async () => {
    if (activeWorkspaceId === null) {
      return;
    }
    setLoading(true);
    setError(null);
    setRefreshTick((prev) => prev + 1);
  }, [activeWorkspaceId]);

  const createWorkspaceGuard = useCallback(() => {
    if (activeWorkspaceId === null) {
      return null;
    }
    const originWorkspaceId = activeWorkspaceId;
    const originEpoch = workspaceEpochRef.current;
    return {
      originWorkspaceId,
      isStale: () =>
        activeWorkspaceIdRef.current !== originWorkspaceId ||
        workspaceEpochRef.current !== originEpoch,
    };
  }, [activeWorkspaceId]);

  const setConversationPinnedAt = useCallback(
    (conversationId: string, pinnedAt: string | null) => {
      setConversations((prev) =>
        prev.map((item) => (item.id === conversationId ? { ...item, pinned_at: pinnedAt } : item)),
      );
    },
    [],
  );

  const createNew = useCallback(
    async (title: string | null): Promise<ConversationResource> => {
      const guard = createWorkspaceGuard();
      if (guard === null) throw new Error('Workspace aktif belum tersedia.');
      return createConversationWithGuard({
        ...guard,
        title,
        create: createConversation,
        onCreated: (created) => setConversations((prev) => upsertConversation(prev, created)),
      });
    },
    [createWorkspaceGuard],
  );

  const renameItem = useCallback(
    async (conversationId: string, title: string): Promise<ConversationResource | null> => {
      const guard = createWorkspaceGuard();
      if (guard === null) throw new Error('Workspace aktif belum tersedia.');
      const updated = await renameConversationRequest({
        conversationId,
        title,
        workspaceId: guard.originWorkspaceId,
      });
      if (guard.isStale()) return null;
      setConversations((prev) => upsertConversation(prev, updated));
      return updated;
    },
    [createWorkspaceGuard],
  );

  const pinItem = useCallback(
    async (conversationId: string, pinned: boolean): Promise<ConversationResource | null> => {
      const guard = createWorkspaceGuard();
      if (guard === null) {
        toast.error('Workspace aktif belum tersedia.');
        return null;
      }
      const previousPinnedAt =
        conversationsRef.current.find((item) => item.id === conversationId)?.pinned_at ?? null;
      return pinConversationWithGuard({
        ...guard,
        conversationId,
        pinned,
        previousPinnedAt,
        pin: pinConversationRequest,
        onOptimistic: setConversationPinnedAt,
        onConfirmed: (updated) => {
          setConversations((prev) =>
            prev.some((item) => item.id === updated.id)
              ? prev.map((item) => (item.id === updated.id ? updated : item))
              : upsertConversation(prev, updated),
          );
        },
        onRollback: setConversationPinnedAt,
        onSuccess: (nextPinned) =>
          toast.success(nextPinned ? 'Percakapan disematkan' : 'Sematan dilepas'),
        onError: (err, nextPinned) =>
          toast.error(resolvePinConversationError(err, nextPinned)),
      });
    },
    [createWorkspaceGuard, setConversationPinnedAt],
  );

  const deleteItem = useCallback(
    async (conversationId: string): Promise<boolean> => {
      const guard = createWorkspaceGuard();
      if (guard === null) throw new Error('Workspace aktif belum tersedia.');
      return deleteConversationWithGuard({
        ...guard,
        conversationId,
        remove: deleteConversationRequest,
        onDeleted: (id) => setConversations((prev) => prev.filter((item) => item.id !== id)),
        onSuccess: () => toast.success('Percakapan dihapus'),
        onError: (err) => toast.error(resolveDeleteConversationError(err)),
      });
    },
    [createWorkspaceGuard],
  );

  const upsertItem = useCallback((item: ConversationResource) => {
    setConversations((prev) => upsertConversation(prev, item));
  }, []);

  const updateTitle = useCallback((conversationId: string, title: string) => {
    setConversations((prev) =>
      prev.map((item) => (item.id === conversationId ? { ...item, title } : item)),
    );
  }, []);

  const filteredConversations = useMemo(
    () => filterConversationsByQuery(conversations, searchQuery),
    [conversations, searchQuery],
  );

  return {
    conversations,
    filteredConversations,
    searchQuery,
    setSearchQuery,
    loading,
    error,
    refresh,
    createNew,
    renameItem,
    pinItem,
    deleteItem,
    upsertItem,
    updateTitle,
  };
}
