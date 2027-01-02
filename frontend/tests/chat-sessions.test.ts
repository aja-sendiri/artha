import { afterEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Sheet } from '@/components/ui/sheet';
import { deleteConversation, isDeleteConversationResult } from '@/features/chat/api/deleteConversation';
import { pinConversation } from '@/features/chat/api/pinConversation';
import {
  ChatDeleteConversationDialog,
  ChatRenameConversationDialog,
} from '@/features/chat/components/chat-history-dialogs';
import { ChatHistoryItem } from '@/features/chat/components/chat-history-item';
import { ChatHistoryPanel } from '@/features/chat/components/chat-history-panel';
import { ChatHistoryPanelMobile } from '@/features/chat/components/chat-history-panel-mobile';
import {
  deleteConversationWithGuard,
  pinConversationWithGuard,
  resolveDeleteConversationError,
  resolvePinConversationError,
} from '@/features/chat/hooks/useChatConversations';
import {
  conversationResourceSchema,
  isConversationResource,
  type ConversationResource,
} from '@/features/chat/types/schema';
import {
  PINNED_CONVERSATIONS_GROUP_LABEL,
  buildConversationShareUrl,
  groupConversationsByDate,
  isConversationPinned,
} from '@/features/chat/utils/chat-formatters';
import { ApiError } from '@/lib/api-client';

const originalFetch = globalThis.fetch;

const BASE_NOW = new Date('2027-01-02T12:00:00.000Z');
const SAMPLE_WORKSPACE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function makeConversation(
  overrides: Partial<ConversationResource> = {},
): ConversationResource {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Analisis stok kopi',
    status: 'active',
    mode: 'manual',
    pinned_at: null,
    created_at: '2027-01-02T08:00:00.000Z',
    updated_at: '2027-01-02T09:00:00.000Z',
    ...overrides,
  };
}

describe('conversation pinned_at schema and helpers', () => {
  test('accepts omitted, null, and ISO string pinned_at while rejecting invalid values', () => {
    const base = {
      id: 'conv-1',
      title: 'Laporan',
      status: 'active',
      created_at: '2027-01-02T08:00:00.000Z',
      updated_at: '2027-01-02T09:00:00.000Z',
    };
    expect(conversationResourceSchema.safeParse(base).success).toBe(true);
    expect(isConversationResource({ ...base, pinned_at: null })).toBe(true);
    expect(
      isConversationResource({ ...base, pinned_at: '2027-01-02T10:00:00.000Z' }),
    ).toBe(true);
    expect(isConversationResource({ ...base, pinned_at: 12345 })).toBe(false);
    expect(isConversationResource({ ...base, pinned_at: true })).toBe(false);
  });

  test('detects pinned state and builds encoded share URLs', () => {
    expect(isConversationPinned(makeConversation({ pinned_at: null }))).toBe(false);
    expect(isConversationPinned(makeConversation({ pinned_at: undefined }))).toBe(false);
    expect(isConversationPinned(makeConversation({ pinned_at: '   ' }))).toBe(false);
    expect(
      isConversationPinned(makeConversation({ pinned_at: '2027-01-02T10:00:00.000Z' })),
    ).toBe(true);

    expect(buildConversationShareUrl('abc/123?x=1', 'https://artha.app')).toBe(
      'https://artha.app/chat?c=abc%2F123%3Fx%3D1',
    );
  });
});

describe('groupConversationsByDate with Disematkan section', () => {
  test('places pinned conversations first sorted by pinned_at desc, then date groups', () => {
    const items: ConversationResource[] = [
      makeConversation({
        id: 'today-unpinned',
        title: 'Hari ini',
        pinned_at: null,
        updated_at: '2027-01-02T11:00:00.000Z',
      }),
      makeConversation({
        id: 'pin-older',
        title: 'Pin lama',
        pinned_at: '2027-01-01T08:00:00.000Z',
        updated_at: '2026-12-20T10:00:00.000Z',
      }),
      makeConversation({
        id: 'pin-newest',
        title: 'Pin terbaru',
        pinned_at: '2027-01-02T10:00:00.000Z',
        updated_at: '2026-12-10T10:00:00.000Z',
      }),
      makeConversation({
        id: 'pin-tie-older-upd',
        title: 'Pin seri lama',
        pinned_at: '2027-01-02T09:00:00.000Z',
        updated_at: '2026-12-25T10:00:00.000Z',
      }),
      makeConversation({
        id: 'pin-tie-newer-upd',
        title: 'Pin seri baru',
        pinned_at: '2027-01-02T09:00:00.000Z',
        updated_at: '2026-12-28T10:00:00.000Z',
      }),
      makeConversation({
        id: 'yesterday-unpinned',
        title: 'Kemarin',
        pinned_at: '   ',
        updated_at: '2027-01-01T11:00:00.000Z',
      }),
    ];

    const grouped = groupConversationsByDate(items, BASE_NOW);
    expect(grouped.map((group) => group.label)).toEqual([
      PINNED_CONVERSATIONS_GROUP_LABEL,
      'Hari Ini',
      'Kemarin',
    ]);
    expect(grouped[0]?.items.map((item) => item.id)).toEqual([
      'pin-newest',
      'pin-tie-newer-upd',
      'pin-tie-older-upd',
      'pin-older',
    ]);
    expect(grouped[1]?.items.map((item) => item.id)).toEqual(['today-unpinned']);
    expect(grouped[2]?.items.map((item) => item.id)).toEqual(['yesterday-unpinned']);
  });

  test('omits Disematkan group when no conversations are pinned', () => {
    const grouped = groupConversationsByDate(
      [makeConversation({ id: 'u1', pinned_at: null })],
      BASE_NOW,
    );
    expect(grouped.map((group) => group.label)).toEqual(['Hari Ini']);
  });
});

describe('pin and delete API helpers', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('pinConversation calls PATCH /api/chat/conversations/:id/pin with boolean body', async () => {
    let capturedUrl = '';
    let capturedMethod = '';
    let capturedBody = '';
    let capturedWorkspace = '';
    const updated = makeConversation({
      id: 'conv/special',
      pinned_at: '2027-01-02T11:30:00.000Z',
    });

    globalThis.fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedMethod = init?.method ?? '';
      capturedBody = String(init?.body ?? '');
      const headers = new Headers(init?.headers);
      capturedWorkspace = headers.get('X-Workspace-Id') ?? '';
      return new Response(
        JSON.stringify({ success: true, message: 'OK', data: updated }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const result = await pinConversation({
      conversationId: 'conv/special',
      pinned: true,
      workspaceId: SAMPLE_WORKSPACE_ID,
    });

    expect(capturedUrl).toEndWith('/api/chat/conversations/conv%2Fspecial/pin');
    expect(capturedMethod).toBe('PATCH');
    expect(JSON.parse(capturedBody)).toEqual({ pinned: true });
    expect(capturedWorkspace).toBe(SAMPLE_WORKSPACE_ID);
    expect(result).toEqual(updated);
  });

  test('deleteConversation calls DELETE and validates { deleted: true, id } response', async () => {
    let capturedUrl = '';
    let capturedMethod = '';

    expect(isDeleteConversationResult({ deleted: true, id: 'conv-1' })).toBe(true);
    expect(isDeleteConversationResult({ deleted: false, id: 'conv-1' })).toBe(false);
    expect(isDeleteConversationResult({ deleted: true, id: '' })).toBe(false);

    globalThis.fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedMethod = init?.method ?? '';
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Deleted',
          data: { deleted: true, id: 'conv-99' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const result = await deleteConversation({
      conversationId: 'conv-99',
      workspaceId: SAMPLE_WORKSPACE_ID,
    });

    expect(capturedUrl).toEndWith('/api/chat/conversations/conv-99');
    expect(capturedMethod).toBe('DELETE');
    expect(result).toEqual({ deleted: true, id: 'conv-99' });
  });

  test('deleteConversation surfaces 409 ApiError for active agent runs', async () => {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: false,
          message: 'Percakapan tidak dapat dihapus selama agen masih berjalan.',
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      );

    await expect(
      deleteConversation({
        conversationId: 'conv-active',
        workspaceId: SAMPLE_WORKSPACE_ID,
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      message: 'Percakapan tidak dapat dihapus selama agen masih berjalan.',
    } satisfies Partial<ApiError>);
  });
});

describe('session mutation guards and error helpers', () => {
  test('pinConversationWithGuard applies optimistic update, confirms, and rolls back on error', async () => {
    const events: string[] = [];
    const serverUpdated = makeConversation({ pinned_at: '2027-01-02T11:55:00.000Z' });

    const confirmed = await pinConversationWithGuard({
      originWorkspaceId: SAMPLE_WORKSPACE_ID,
      conversationId: serverUpdated.id,
      pinned: true,
      previousPinnedAt: null,
      isStale: () => false,
      pin: async () => serverUpdated,
      onOptimistic: (id, pinnedAt) => events.push(`opt:${id}:${pinnedAt !== null}`),
      onConfirmed: (item) => events.push(`confirm:${item.pinned_at}`),
      onRollback: () => events.push('rollback'),
      onSuccess: (pinned) => events.push(`success:${pinned}`),
      onError: () => events.push('error'),
    });

    expect(confirmed).toEqual(serverUpdated);
    expect(events).toEqual([
      `opt:${serverUpdated.id}:true`,
      `confirm:${serverUpdated.pinned_at}`,
      'success:true',
    ]);

    const failEvents: string[] = [];
    const failed = await pinConversationWithGuard({
      originWorkspaceId: SAMPLE_WORKSPACE_ID,
      conversationId: serverUpdated.id,
      pinned: false,
      previousPinnedAt: serverUpdated.pinned_at ?? null,
      isStale: () => false,
      pin: async () => {
        throw new Error('Koneksi terputus');
      },
      onOptimistic: () => failEvents.push('opt'),
      onConfirmed: () => failEvents.push('confirm'),
      onRollback: (_id, prev) => failEvents.push(`rollback:${prev}`),
      onSuccess: () => failEvents.push('success'),
      onError: (err, pinned) => failEvents.push(`err:${String(pinned)}:${err instanceof Error}`),
    });

    expect(failed).toBeNull();
    expect(failEvents).toEqual([
      'opt',
      `rollback:${serverUpdated.pinned_at}`,
      'err:false:true',
    ]);

    const staleEvents: string[] = [];
    const staleResult = await pinConversationWithGuard({
      originWorkspaceId: SAMPLE_WORKSPACE_ID,
      conversationId: serverUpdated.id,
      pinned: true,
      previousPinnedAt: null,
      isStale: () => true,
      pin: async () => serverUpdated,
      onOptimistic: () => staleEvents.push('opt'),
      onConfirmed: () => staleEvents.push('confirm'),
      onRollback: () => staleEvents.push('rollback'),
      onSuccess: () => staleEvents.push('success'),
      onError: () => staleEvents.push('error'),
    });
    expect(staleResult).toBeNull();
    expect(staleEvents).toEqual(['opt']);
  });

  test('deleteConversationWithGuard handles success, stale workspace, and 409 rethrow', async () => {
    const events: string[] = [];
    const deleted = await deleteConversationWithGuard({
      originWorkspaceId: SAMPLE_WORKSPACE_ID,
      conversationId: 'conv-1',
      isStale: () => false,
      remove: async () => ({ deleted: true, id: 'conv-1' }),
      onDeleted: (id) => events.push(`deleted:${id}`),
      onSuccess: () => events.push('success'),
      onError: () => events.push('error'),
    });
    expect(deleted).toBe(true);
    expect(events).toEqual(['deleted:conv-1', 'success']);

    const staleEvents: string[] = [];
    const staleDeleted = await deleteConversationWithGuard({
      originWorkspaceId: SAMPLE_WORKSPACE_ID,
      conversationId: 'conv-2',
      isStale: () => true,
      remove: async () => ({ deleted: true, id: 'conv-2' }),
      onDeleted: () => staleEvents.push('deleted'),
      onSuccess: () => staleEvents.push('success'),
      onError: () => staleEvents.push('error'),
    });
    expect(staleDeleted).toBe(false);
    expect(staleEvents).toEqual([]);

    const conflictEvents: string[] = [];
    const conflictError = new ApiError('Agen masih berjalan.', 409, 'HTTP_ERROR');
    await expect(
      deleteConversationWithGuard({
        originWorkspaceId: SAMPLE_WORKSPACE_ID,
        conversationId: 'conv-3',
        isStale: () => false,
        remove: async () => {
          throw conflictError;
        },
        onDeleted: () => conflictEvents.push('deleted'),
        onSuccess: () => conflictEvents.push('success'),
        onError: () => conflictEvents.push('error'),
      }),
    ).rejects.toBe(conflictError);
    expect(conflictEvents).toEqual(['error']);

    await expect(
      deleteConversationWithGuard({
        originWorkspaceId: SAMPLE_WORKSPACE_ID,
        conversationId: 'conv-4',
        isStale: () => false,
        remove: async () => {
          throw conflictError;
        },
        onDeleted: () => undefined,
        onSuccess: () => undefined,
      }),
    ).rejects.toBe(conflictError);
  });

  test('resolves Indonesian fallback error messages for pin and delete actions', () => {
    expect(resolvePinConversationError(null, true)).toBe('Gagal menyematkan percakapan.');
    expect(resolvePinConversationError(null, false)).toBe('Gagal melepas sematan percakapan.');
    expect(resolvePinConversationError(new Error('Server sibuk'), true)).toBe('Server sibuk');

    expect(resolveDeleteConversationError(new ApiError('', 409, 'HTTP_ERROR'))).toBe(
      'Percakapan tidak dapat dihapus selama agen masih berjalan.',
    );
    expect(resolveDeleteConversationError(new ApiError('Sesi aktif', 409, 'HTTP_ERROR'))).toBe(
      'Sesi aktif',
    );
    expect(resolveDeleteConversationError(null)).toBe(
      'Gagal menghapus percakapan. Coba lagi beberapa saat.',
    );
  });
});

describe('chat history SSR rendering', () => {
  const pinnedConv = makeConversation({
    id: 'pin-1',
    title: 'Rekap bulanan',
    pinned_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  const regularConv = makeConversation({
    id: 'reg-1',
    title: 'Cek stok teh',
    pinned_at: null,
    updated_at: new Date().toISOString(),
  });

  test('renders ChatHistoryPanel with Disematkan group ahead of date groups', () => {
    const html = renderToStaticMarkup(
      createElement(ChatHistoryPanel, {
        conversations: [regularConv, pinnedConv],
        activeConversationId: pinnedConv.id,
        searchQuery: '',
        onSearchChange: () => undefined,
        loading: false,
        error: null,
        onRetry: () => undefined,
        onSelectConversation: () => undefined,
        onNewConversation: () => undefined,
        onPinConversation: async () => null,
        onRenameConversation: async () => null,
        onDeleteConversation: async () => true,
      }),
    );

    const pinnedHeadingIndex = html.indexOf('Disematkan');
    const todayHeadingIndex = html.indexOf('Hari Ini');
    expect(pinnedHeadingIndex).toBeGreaterThan(-1);
    expect(todayHeadingIndex).toBeGreaterThan(pinnedHeadingIndex);
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('Opsi untuk Rekap bulanan');
    expect(html).toContain('Opsi untuk Cek stok teh');
    expect(html).toContain('(Disematkan)');
  });

  test('renders ChatHistoryPanel cleanly without optional session callbacks', () => {
    const html = renderToStaticMarkup(
      createElement(ChatHistoryPanel, {
        conversations: [regularConv],
        activeConversationId: null,
        searchQuery: '',
        onSearchChange: () => undefined,
        loading: false,
        error: null,
        onRetry: () => undefined,
        onSelectConversation: () => undefined,
        onNewConversation: () => undefined,
      }),
    );

    expect(html).toContain('Cek stok teh');
    expect(html).toContain('Opsi untuk Cek stok teh');
  });

  test('renders ChatHistoryPanelMobile with 44px tap targets and always-visible menu trigger', () => {
    const html = renderToStaticMarkup(
      createElement(
        Sheet,
        { open: true, onOpenChange: () => undefined },
        createElement(ChatHistoryPanelMobile, {
          conversations: [regularConv, pinnedConv],
          activeConversationId: regularConv.id,
          searchQuery: '',
          onSearchChange: () => undefined,
          loading: false,
          error: null,
          onRetry: () => undefined,
          onSelectConversation: () => undefined,
          onNewConversation: () => undefined,
          onPinConversation: async () => null,
          onRenameConversation: async () => null,
          onDeleteConversation: async () => true,
        }),
      ),
    );

    const pinnedIndex = html.indexOf('Disematkan');
    const todayIndex = html.indexOf('Hari Ini');
    expect(pinnedIndex).toBeGreaterThan(-1);
    expect(todayIndex).toBeGreaterThan(pinnedIndex);
    expect(html).toContain('size-11');
    expect(html).toContain('min-h-11');
    expect(html).toContain('opacity-100');
  });

  test('renders ChatHistoryItem desktop hover classes and mobile compact classes', () => {
    const desktopInactive = renderToStaticMarkup(
      createElement(
        'ul',
        null,
        createElement(ChatHistoryItem, {
          conversation: regularConv,
          isActive: false,
          onSelect: () => undefined,
          onTogglePin: () => undefined,
        }),
      ),
    );
    expect(desktopInactive).toContain('group-hover/history-item:opacity-100');
    expect(desktopInactive).toContain('group-focus-within/history-item:opacity-100');
    expect(desktopInactive).toContain('opacity-0');

    const mobilePinned = renderToStaticMarkup(
      createElement(
        'ul',
        null,
        createElement(ChatHistoryItem, {
          conversation: pinnedConv,
          isActive: true,
          compact: true,
          onSelect: () => undefined,
          onTogglePin: () => undefined,
        }),
      ),
    );
    expect(mobilePinned).toContain('size-11 opacity-100');
    expect(mobilePinned).toContain('min-h-11');
    expect(mobilePinned).toContain('aria-current="true"');
  });

  test('renders rename and delete dialog components cleanly when closed', () => {
    const renameHtml = renderToStaticMarkup(
      createElement(ChatRenameConversationDialog, {
        conversation: regularConv,
        open: false,
        onOpenChange: () => undefined,
        onRename: async () => null,
      }),
    );
    const deleteHtml = renderToStaticMarkup(
      createElement(ChatDeleteConversationDialog, {
        conversation: regularConv,
        open: false,
        onOpenChange: () => undefined,
        onConfirmDelete: async () => true,
      }),
    );

    expect(typeof renameHtml).toBe('string');
    expect(typeof deleteHtml).toBe('string');
  });
});
