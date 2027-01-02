import { describe, expect, test } from 'bun:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthContext, type AuthContextValue } from '@/context/auth-context';
import { ChatDock } from '@/features/chat/components/chat-dock';
import { ChatShell } from '@/features/chat/components/chat-shell';
import { ChatShellMobile } from '@/features/chat/components/chat-shell-mobile';
import type { UseChatResult } from '@/features/chat/hooks/useChat.types';
import type {
  AskUserPayload,
  ChatDraftSummary,
  ChatMessageResource,
  ConversationResource,
} from '@/features/chat/types/schema';

const SAMPLE_TIME = '2027-01-02T11:42:00.000Z';
const WORKSPACE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CONVERSATION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PENDING_DRAFT_ID = '11111111-1111-4111-8111-111111111111';
const EXECUTED_DRAFT_ID = '22222222-2222-4222-8222-222222222222';
const UNRESOLVED_DRAFT_ID = '33333333-3333-4333-8333-333333333333';
const UNDEFINED_STATUS_DRAFT_ID = '44444444-4444-4444-8444-444444444444';

const mockAuthValue: AuthContextValue = {
  session: null,
  user: null,
  loading: false,
  isConfigured: true,
  authEvent: null,
  isRecoveryMode: false,
  signOut: async () => undefined,
};

function makeConversation(overrides: Partial<ConversationResource> = {}): ConversationResource {
  return {
    id: CONVERSATION_ID,
    title: 'Analisis stok kopi',
    status: 'active',
    mode: 'manual',
    pinned_at: null,
    created_at: SAMPLE_TIME,
    updated_at: SAMPLE_TIME,
    ...overrides,
  };
}

function makeDraft(overrides: Partial<ChatDraftSummary> = {}): ChatDraftSummary {
  return {
    draftId: PENDING_DRAFT_ID,
    actionType: 'purchase_order_draft',
    title: 'PO Kopi Arabika',
    summary: 'Pesan 10 kg kopi dari pemasok aktif',
    status: 'pending_review',
    statusResolved: true,
    ...overrides,
  };
}

const sampleMessages: readonly ChatMessageResource[] = [
  {
    id: 'msg-u1',
    conversation_id: CONVERSATION_ID,
    role: 'user',
    content: 'Tolong cek stok kopi dan buat draf PO.',
    parts: [{ type: 'text', text: 'Tolong cek stok kopi dan buat draf PO.' }],
    context_files: [],
    created_at: SAMPLE_TIME,
  },
  {
    id: 'msg-a1',
    conversation_id: CONVERSATION_ID,
    role: 'assistant',
    content: 'Draf aksi sudah disiapkan untuk ditinjau.',
    parts: [{ type: 'text', text: 'Draf aksi sudah disiapkan untuk ditinjau.' }],
    context_files: [],
    created_at: SAMPLE_TIME,
  },
];

const sampleAskUser: AskUserPayload = {
  question: 'Pilih pemasok utama untuk pengiriman minggu ini?',
  context: 'Ada dua pemasok aktif dengan stok tersedia.',
  options: [{ label: 'Pemasok A', description: 'Estimasi 2 hari' }],
  allow_free_text: true,
};

function makeMockChat(overrides: Partial<UseChatResult> = {}): UseChatResult {
  const conversation = makeConversation();
  return {
    activeWorkspaceId: WORKSPACE_ID,
    conversationsState: {
      conversations: [conversation],
      filteredConversations: [conversation],
      searchQuery: '',
      setSearchQuery: () => undefined,
      loading: false,
      error: null,
      refresh: async () => undefined,
      createNew: async () => conversation,
      renameItem: async () => conversation,
      pinItem: async () => conversation,
      deleteItem: async () => true,
      upsertItem: () => undefined,
      updateTitle: () => undefined,
    },
    activeConversation: null,
    activeConversationId: null,
    messages: [],
    detailLoading: false,
    detailError: null,
    invalidConversationParam: false,
    mode: 'manual',
    setMode: () => undefined,
    runStatus: null,
    activeRunId: null,
    hasRunStarted: false,
    traceSteps: [],
    reasoningSteps: [],
    taskPlan: null,
    hitMaxSteps: false,
    streamingText: '',
    latestDrafts: [],
    activeAskUser: null,
    activeAskUserKey: null,
    isStreaming: false,
    isCancelling: false,
    runError: null,
    streamError: null,
    composer: {
      value: [],
      setValue: () => undefined,
      attachments: [],
      setAttachments: () => undefined,
      handleFiles: () => undefined,
      duplicateWarning: null,
      plainText: '',
      charCount: 0,
      isOverLimit: false,
      isSubmitting: false,
      isUploadingFiles: false,
      submitError: null,
      submitText: async () => undefined,
      clearError: () => undefined,
    },
    isRailOpen: true,
    toggleRail: () => undefined,
    isHistorySheetOpen: false,
    setHistorySheetOpen: () => undefined,
    selectConversation: () => undefined,
    startNewConversation: () => undefined,
    renameConversation: async () => undefined,
    pinConversation: async () => undefined,
    deleteConversation: async () => undefined,
    updateDraftStatus: () => undefined,
    answerAskUser: async () => undefined,
    dismissAskUser: async () => undefined,
    skipAskUser: async () => undefined,
    retryLoadConversation: () => undefined,
    retryStream: () => undefined,
    retryLastPrompt: undefined,
    stopRun: async () => undefined,
    notifyDraftDecision: () => undefined,
    rewind: {
      target: null,
      isRewinding: false,
      error: null,
      setTarget: () => undefined,
      clearTarget: () => undefined,
      confirmRewind: async () => undefined,
    },
    ...overrides,
  };
}

function renderWithProviders(node: ReactElement): string {
  return renderToStaticMarkup(
    createElement(
      AuthContext.Provider,
      { value: mockAuthValue },
      createElement(
        MemoryRouter,
        null,
        createElement(TooltipProvider, null, node),
      ),
    ),
  );
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe('ChatShell and ChatShellMobile integration', () => {
  test('renders ChatSuggestions above composer on welcome state without draft dock', () => {
    const chat = makeMockChat();
    const desktopHtml = renderWithProviders(createElement(ChatShell, { chat }));
    const mobileHtml = renderWithProviders(createElement(ChatShellMobile, { chat }));

    for (const html of [desktopHtml, mobileHtml]) {
      expect(html).toContain('aria-label="Saran perintah cepat"');
      expect(html).toContain('Cek produk dengan stok menipis');
      expect(html).not.toContain('aria-label="Draf aksi siap ditinjau"');
      expect(html).not.toContain('Menunggu persetujuan');
      expect(html).not.toContain('\u2014');
    }

    expect(desktopHtml).toContain('aria-label="Opsi untuk Analisis stok kopi"');
  });

  test('docks only resolved pending_review drafts above composer and hides them in stream', () => {
    const pendingDraft = makeDraft({
      draftId: PENDING_DRAFT_ID,
      title: 'PO Kopi Arabika',
      status: 'pending_review',
      statusResolved: true,
    });
    const executedDraft = makeDraft({
      draftId: EXECUTED_DRAFT_ID,
      title: 'Faktur Lama',
      status: 'executed',
      statusResolved: true,
    });
    const unresolvedDraft = makeDraft({
      draftId: UNRESOLVED_DRAFT_ID,
      title: 'PO Belum Pasti',
      status: 'pending_review',
      statusResolved: false,
    });
    const undefinedStatusDraft = makeDraft({
      draftId: UNDEFINED_STATUS_DRAFT_ID,
      title: 'PO Baru Live',
      status: 'pending_review',
      statusResolved: undefined,
    });

    const chat = makeMockChat({
      activeConversation: makeConversation(),
      activeConversationId: CONVERSATION_ID,
      messages: sampleMessages,
      runStatus: 'completed',
      traceSteps: [
        {
          id: 'step-1',
          toolCallId: 'call-1',
          toolName: 'create_action_draft',
          stepNumber: 1,
          status: 'completed',
          latencyMs: 120,
          errorMessage: null,
          resultSummary: { draft_id: PENDING_DRAFT_ID, status: 'pending_review' },
        },
      ],
      latestDrafts: [pendingDraft, executedDraft, unresolvedDraft, undefinedStatusDraft],
    });

    const desktopHtml = renderWithProviders(createElement(ChatShell, { chat }));
    const mobileHtml = renderWithProviders(createElement(ChatShellMobile, { chat }));

    for (const html of [desktopHtml, mobileHtml]) {
      expect(html).not.toContain('aria-label="Saran perintah cepat"');
      expect(html).toContain('aria-label="Draf aksi siap ditinjau"');
      expect(countOccurrences(html, 'PO Kopi Arabika')).toBe(1);
      expect(html).not.toContain('Menunggu persetujuan');
      expect(html).toContain('Draf selesai dijalankan: Faktur Lama');
      expect(html).toContain('Memeriksa status draf...');
      expect(html).not.toContain('PO Belum Pasti');
      expect(html).not.toContain('PO Baru Live');
      expect(html).not.toContain('\u2014');
    }
  });

  test('keeps ChatAskUserCard above ChatPendingDraftDock in a scrollable dock container', () => {
    const html = renderWithProviders(
      createElement(ChatDock, {
        showWelcome: false,
        workspaceId: WORKSPACE_ID,
        conversationId: CONVERSATION_ID,
        pendingDrafts: [makeDraft()],
        activeAskUser: sampleAskUser,
        onSelectSuggestion: () => undefined,
        onAnswerAskUser: async () => undefined,
        onDraftDecisionComplete: () => undefined,
        onDraftStatusChange: () => undefined,
      }),
    );

    const askIndex = html.indexOf(sampleAskUser.question);
    const dockIndex = html.indexOf('aria-label="Draf aksi siap ditinjau"');

    expect(askIndex).toBeGreaterThan(-1);
    expect(dockIndex).toBeGreaterThan(askIndex);
    expect(html).toContain('overflow-y-auto');
    expect(html).toContain('max-h-[45dvh]');
  });

  test('supports mobile welcome suggestion spacing and mobile dock height limit', () => {
    const welcomeHtml = renderWithProviders(
      createElement(ChatDock, {
        showWelcome: true,
        workspaceId: WORKSPACE_ID,
        conversationId: null,
        pendingDrafts: [],
        activeAskUser: null,
        isMobile: true,
        onSelectSuggestion: () => undefined,
        onAnswerAskUser: async () => undefined,
        onDraftDecisionComplete: () => undefined,
        onDraftStatusChange: () => undefined,
      }),
    );
    expect(welcomeHtml).toContain('mb-2');
    expect(welcomeHtml).toContain('px-3');
    expect(welcomeHtml).not.toContain('max-w-3xl');

    const activeHtml = renderWithProviders(
      createElement(ChatDock, {
        showWelcome: false,
        workspaceId: WORKSPACE_ID,
        conversationId: CONVERSATION_ID,
        pendingDrafts: [makeDraft()],
        activeAskUser: sampleAskUser,
        isMobile: true,
        onSelectSuggestion: () => undefined,
        onAnswerAskUser: async () => undefined,
        onDraftDecisionComplete: () => undefined,
        onDraftStatusChange: () => undefined,
      }),
    );
    expect(activeHtml).toContain('max-h-[55dvh]');
  });

  test('returns empty markup in ChatDock when active conversation has no prompts or drafts', () => {
    const html = renderWithProviders(
      createElement(ChatDock, {
        showWelcome: false,
        workspaceId: WORKSPACE_ID,
        conversationId: CONVERSATION_ID,
        pendingDrafts: [],
        activeAskUser: null,
        onSelectSuggestion: () => undefined,
        onAnswerAskUser: async () => undefined,
        onDraftDecisionComplete: () => undefined,
        onDraftStatusChange: () => undefined,
      }),
    );
    expect(html).toBe('');
  });
});
