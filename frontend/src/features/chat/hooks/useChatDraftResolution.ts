import { useEffect, useMemo, useRef } from 'react';
import { getApprovalById } from '@/features/approvals/api/getApprovalById';
import type { ChatDraftSummary } from '@/features/chat/types/schema';

export type DraftStatusResolver = (
  draftId: string,
  status: string,
  executionError?: string | null,
) => void;

export type DraftApprovalFetcher = (
  draftId: string,
  signal: AbortSignal,
  workspaceId: string,
  options: { readonly silent: true },
) => Promise<{
  readonly status: string;
  readonly execution_error?: string | null | undefined;
}>;

export interface ResolveUnresolvedDraftsParams {
  readonly workspaceId: string;
  readonly draftIds: readonly string[];
  readonly inFlightKeys: Set<string>;
  readonly settledKeys: Set<string>;
  readonly signal: AbortSignal;
  readonly isStale: () => boolean;
  readonly fetchApproval: DraftApprovalFetcher;
  readonly onResolved: DraftStatusResolver;
}

export interface UseChatDraftResolutionOptions {
  readonly activeWorkspaceId: string | null;
  readonly conversationId: string | null;
  readonly drafts: readonly ChatDraftSummary[];
  readonly onResolved: DraftStatusResolver;
}

export function buildDraftResolutionKey(workspaceId: string, draftId: string): string {
  return `${workspaceId}:${draftId}`;
}

export function getUnresolvedDraftIds(drafts: readonly ChatDraftSummary[]): readonly string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const draft of drafts) {
    if (draft.statusResolved !== false) {
      continue;
    }
    const trimmedId = draft.draftId.trim();
    if (trimmedId === '' || seen.has(trimmedId)) {
      continue;
    }
    seen.add(trimmedId);
    ids.push(trimmedId);
  }
  return ids;
}

export async function resolveUnresolvedDrafts({
  workspaceId,
  draftIds,
  inFlightKeys,
  settledKeys,
  signal,
  isStale,
  fetchApproval,
  onResolved,
}: ResolveUnresolvedDraftsParams): Promise<void> {
  if (signal.aborted || isStale() || workspaceId.trim() === '' || draftIds.length === 0) {
    return;
  }

  const pendingTargets: { readonly draftId: string; readonly key: string }[] = [];
  for (const draftId of draftIds) {
    const trimmedId = draftId.trim();
    if (trimmedId === '') {
      continue;
    }
    const key = buildDraftResolutionKey(workspaceId, trimmedId);
    if (inFlightKeys.has(key) || settledKeys.has(key)) {
      continue;
    }
    inFlightKeys.add(key);
    pendingTargets.push({ draftId: trimmedId, key });
  }

  if (pendingTargets.length === 0) {
    return;
  }

  await Promise.all(
    pendingTargets.map(async ({ draftId, key }) => {
      try {
        const resolved = await fetchApproval(draftId, signal, workspaceId, { silent: true });
        if (signal.aborted || isStale()) {
          return;
        }
        settledKeys.add(key);
        onResolved(draftId, resolved.status, resolved.execution_error ?? null);
      } catch {
        if (!signal.aborted && !isStale()) {
          settledKeys.add(key);
        }
      } finally {
        if (!isStale()) {
          inFlightKeys.delete(key);
        }
      }
    }),
  );
}

export function useChatDraftResolution({
  activeWorkspaceId,
  conversationId,
  drafts,
  onResolved,
}: UseChatDraftResolutionOptions): void {
  const onResolvedRef = useRef<DraftStatusResolver>(onResolved);
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const settledKeysRef = useRef<Set<string>>(new Set());
  const scopeControllerRef = useRef<AbortController | null>(null);
  const scopeEpochRef = useRef(0);

  useEffect(() => {
    onResolvedRef.current = onResolved;
  }, [onResolved]);

  useEffect(() => {
    const controller = new AbortController();
    const inFlightKeys = inFlightKeysRef.current;
    const settledKeys = settledKeysRef.current;
    scopeControllerRef.current = controller;
    scopeEpochRef.current += 1;
    inFlightKeys.clear();
    settledKeys.clear();
    return () => {
      controller.abort();
      if (scopeControllerRef.current === controller) {
        scopeControllerRef.current = null;
      }
      scopeEpochRef.current += 1;
      inFlightKeys.clear();
      settledKeys.clear();
    };
  }, [activeWorkspaceId, conversationId]);

  const unresolvedDraftIds = useMemo(() => getUnresolvedDraftIds(drafts), [drafts]);
  const unresolvedDraftKey = unresolvedDraftIds.join('\0');

  useEffect(() => {
    if (activeWorkspaceId === null || unresolvedDraftIds.length === 0) {
      return;
    }
    const controller = scopeControllerRef.current;
    if (controller === null || controller.signal.aborted) {
      return;
    }
    const originEpoch = scopeEpochRef.current;
    void resolveUnresolvedDrafts({
      workspaceId: activeWorkspaceId,
      draftIds: unresolvedDraftIds,
      inFlightKeys: inFlightKeysRef.current,
      settledKeys: settledKeysRef.current,
      signal: controller.signal,
      isStale: () => controller.signal.aborted || scopeEpochRef.current !== originEpoch,
      fetchApproval: (draftId, signal, workspaceId, options) =>
        getApprovalById(draftId, signal, workspaceId, options),
      onResolved: (draftId, status, executionError) => {
        onResolvedRef.current(draftId, status, executionError);
      },
    });
  }, [activeWorkspaceId, conversationId, unresolvedDraftKey, unresolvedDraftIds]);
}
