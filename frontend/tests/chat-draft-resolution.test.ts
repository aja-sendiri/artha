import { describe, expect, test } from 'bun:test';
import {
  buildDraftResolutionKey,
  getUnresolvedDraftIds,
  resolveUnresolvedDrafts,
} from '@/features/chat/hooks/useChatDraftResolution';
import type { ChatDraftSummary } from '@/features/chat/types/schema';

const DRAFT_1 = '11111111-1111-4111-8111-111111111111';
const DRAFT_2 = '22222222-2222-4222-8222-222222222222';
const DRAFT_3 = '33333333-3333-4333-8333-333333333333';
const WS_1 = 'ws-1';

function makeDraft(overrides: Partial<ChatDraftSummary>): ChatDraftSummary {
  return {
    draftId: DRAFT_1,
    actionType: 'purchase_order_draft',
    title: 'PO Kopi',
    summary: 'Ringkasan',
    status: 'pending_review',
    statusResolved: false,
    ...overrides,
  };
}

describe('useChatDraftResolution helpers', () => {
  test('collects unique non-empty unresolved draft ids only', () => {
    const ids = getUnresolvedDraftIds([
      makeDraft({ draftId: DRAFT_1, statusResolved: false }),
      makeDraft({ draftId: ` ${DRAFT_1} `, statusResolved: false }),
      makeDraft({ draftId: DRAFT_2, statusResolved: true }),
      makeDraft({ draftId: DRAFT_3, statusResolved: undefined }),
      makeDraft({ draftId: '   ', statusResolved: false }),
      makeDraft({ draftId: DRAFT_3, statusResolved: false }),
    ]);

    expect(ids).toEqual([DRAFT_1, DRAFT_3]);
    expect(buildDraftResolutionKey(WS_1, DRAFT_1)).toBe('ws-1:11111111-1111-4111-8111-111111111111');
  });

  test('resolves drafts in parallel, preserves execution_error on failure, and dedups keys', async () => {
    const inFlightKeys = new Set<string>();
    const settledKeys = new Set<string>();
    const controller = new AbortController();
    const fetched: string[] = [];
    const resolvedUpdates: {
      readonly draftId: string;
      readonly status: string;
      readonly executionError: string | null | undefined;
    }[] = [];

    await resolveUnresolvedDrafts({
      workspaceId: WS_1,
      draftIds: [DRAFT_1, DRAFT_2],
      inFlightKeys,
      settledKeys,
      signal: controller.signal,
      isStale: () => false,
      fetchApproval: async (draftId, signal, workspaceId, options) => {
        expect(signal).toBe(controller.signal);
        expect(workspaceId).toBe(WS_1);
        expect(options).toEqual({ silent: true });
        fetched.push(draftId);
        if (draftId === DRAFT_2) {
          return { status: 'failed', execution_error: 'Timeout integrasi' };
        }
        return { status: 'pending_review', execution_error: null };
      },
      onResolved: (draftId, status, executionError) => {
        resolvedUpdates.push({ draftId, status, executionError });
      },
    });

    expect(fetched).toEqual([DRAFT_1, DRAFT_2]);
    expect(resolvedUpdates).toEqual([
      { draftId: DRAFT_1, status: 'pending_review', executionError: null },
      { draftId: DRAFT_2, status: 'failed', executionError: 'Timeout integrasi' },
    ]);
    expect(inFlightKeys.size).toBe(0);
    expect(settledKeys.has(buildDraftResolutionKey(WS_1, DRAFT_1))).toBe(true);
    expect(settledKeys.has(buildDraftResolutionKey(WS_1, DRAFT_2))).toBe(true);

    inFlightKeys.add(buildDraftResolutionKey(WS_1, DRAFT_3));
    await resolveUnresolvedDrafts({
      workspaceId: WS_1,
      draftIds: [DRAFT_1, DRAFT_2, DRAFT_3],
      inFlightKeys,
      settledKeys,
      signal: controller.signal,
      isStale: () => false,
      fetchApproval: async (draftId) => {
        fetched.push(draftId);
        return { status: 'executed' };
      },
      onResolved: () => undefined,
    });
    expect(fetched).toEqual([DRAFT_1, DRAFT_2]);
  });

  test('marks non-abort failures settled until scope reset, then retries cleanly', async () => {
    const inFlightKeys = new Set<string>();
    const settledKeys = new Set<string>();
    const controller = new AbortController();
    let attempts = 0;

    await resolveUnresolvedDrafts({
      workspaceId: WS_1,
      draftIds: [DRAFT_1],
      inFlightKeys,
      settledKeys,
      signal: controller.signal,
      isStale: () => false,
      fetchApproval: async () => {
        attempts += 1;
        throw new Error('500 Server Error');
      },
      onResolved: () => undefined,
    });

    expect(attempts).toBe(1);
    expect(inFlightKeys.size).toBe(0);
    expect(settledKeys.has(buildDraftResolutionKey(WS_1, DRAFT_1))).toBe(true);

    await resolveUnresolvedDrafts({
      workspaceId: WS_1,
      draftIds: [DRAFT_1],
      inFlightKeys,
      settledKeys,
      signal: controller.signal,
      isStale: () => false,
      fetchApproval: async () => {
        attempts += 1;
        return { status: 'executed' };
      },
      onResolved: () => undefined,
    });
    expect(attempts).toBe(1);

    settledKeys.clear();
    const resolvedAfterReset: string[] = [];
    await resolveUnresolvedDrafts({
      workspaceId: WS_1,
      draftIds: [DRAFT_1],
      inFlightKeys,
      settledKeys,
      signal: controller.signal,
      isStale: () => false,
      fetchApproval: async () => {
        attempts += 1;
        return { status: 'executed' };
      },
      onResolved: (draftId, status) => {
        resolvedAfterReset.push(`${draftId}:${status}`);
      },
    });

    expect(attempts).toBe(2);
    expect(resolvedAfterReset).toEqual([`${DRAFT_1}:executed`]);
  });

  test('ignores results and skips settling when aborted or stale before completion', async () => {
    const inFlightKeys = new Set<string>();
    const settledKeys = new Set<string>();
    const controller = new AbortController();
    let stale = false;
    const resolvedUpdates: string[] = [];
    let release!: () => void;

    const task = resolveUnresolvedDrafts({
      workspaceId: WS_1,
      draftIds: [DRAFT_1],
      inFlightKeys,
      settledKeys,
      signal: controller.signal,
      isStale: () => stale,
      fetchApproval: async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return { status: 'executed' };
      },
      onResolved: (draftId, status) => {
        resolvedUpdates.push(`${draftId}:${status}`);
      },
    });

    expect(inFlightKeys.has(buildDraftResolutionKey(WS_1, DRAFT_1))).toBe(true);
    stale = true;
    controller.abort();
    inFlightKeys.clear();
    inFlightKeys.add(buildDraftResolutionKey(WS_1, DRAFT_1));
    release();
    await task;

    expect(resolvedUpdates).toEqual([]);
    expect(settledKeys.size).toBe(0);
    expect(inFlightKeys.has(buildDraftResolutionKey(WS_1, DRAFT_1))).toBe(true);
  });

  test('skips blank workspaceId and draftId values', async () => {
    let calls = 0;
    await resolveUnresolvedDrafts({
      workspaceId: '   ',
      draftIds: [DRAFT_1],
      inFlightKeys: new Set(),
      settledKeys: new Set(),
      signal: new AbortController().signal,
      isStale: () => false,
      fetchApproval: async () => {
        calls += 1;
        return { status: 'executed' };
      },
      onResolved: () => undefined,
    });
    expect(calls).toBe(0);

    await resolveUnresolvedDrafts({
      workspaceId: WS_1,
      draftIds: ['   '],
      inFlightKeys: new Set(),
      settledKeys: new Set(),
      signal: new AbortController().signal,
      isStale: () => false,
      fetchApproval: async () => {
        calls += 1;
        return { status: 'executed' };
      },
      onResolved: () => undefined,
    });
    expect(calls).toBe(0);
  });
});
