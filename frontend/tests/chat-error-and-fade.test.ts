import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ChatHeaderMobile } from '@/features/chat/components/chat-header-mobile';
import { ChatSessionTitle } from '@/features/chat/components/chat-session-title';
import { ChatErrorAlert } from '@/features/chat/components/chat-states';
import { ChatThread } from '@/features/chat/components/chat-thread';
import { ChatThreadMobile } from '@/features/chat/components/chat-thread-mobile';
import type { ChatMessageResource } from '@/features/chat/types/schema';

const SAMPLE_TIME = '2027-01-01T12:30:00.000Z';

const userOnlyMessages: readonly ChatMessageResource[] = [
  {
    id: 'msg-user-1',
    conversation_id: 'conv-1',
    role: 'user',
    content: 'Hello',
    parts: [{ type: 'text', text: 'Hello' }],
    context_files: [],
    created_at: SAMPLE_TIME,
  },
];

function renderThread(
  isMobile: boolean,
  overrides: {
    runStatus: 'failed' | 'running' | 'completed';
    runError?: string | null;
    streamError?: string | null;
    onRetryRun?: () => void;
    onRetryStream?: () => void;
  },
): string {
  const props = {
    workspaceId: 'ws-1',
    conversationId: 'conv-1',
    messages: userOnlyMessages,
    loading: false,
    error: null,
    onRetry: () => {},
    onRetryStream: overrides.onRetryStream ?? (() => {}),
    onRetryRun: overrides.onRetryRun,
    runStatus: overrides.runStatus,
    runId: 'run-1',
    traceSteps: [],
    latestDrafts: [],
    runError: overrides.runError ?? null,
    streamError: overrides.streamError ?? null,
    onDraftDecision: () => {},
  };
  return renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      isMobile
        ? createElement(ChatThreadMobile, props)
        : createElement(ChatThread, props),
    ),
  );
}

describe('chat execution failure vs SSE stream error alerts', () => {
  for (const isMobile of [false, true]) {
    const label = isMobile ? 'ChatThreadMobile' : 'ChatThread';

    test(`${label} shows fallback agent failure alert and retry button when streamError is null`, () => {
      const html = renderThread(isMobile, {
        runStatus: 'failed',
        runError: null,
        streamError: null,
        onRetryRun: () => {},
      });

      expect(html).toContain('Respons agen gagal');
      expect(html).toContain('Terjadi kendala saat memproses permintaan. Silakan coba lagi.');
      expect(html).toContain('Coba lagi');
      expect(html).not.toContain('Koneksi pembaruan terganggu');
      expect(html.indexOf('Eksekusi agen gagal')).toBeLessThan(
        html.indexOf('Respons agen gagal'),
      );
      expect(html).toContain('chat-message-fade-in');

      const withoutRetryHtml = renderThread(isMobile, {
        runStatus: 'failed',
        runError: '   ',
        streamError: null,
      });
      expect(withoutRetryHtml).toContain('Respons agen gagal');
      expect(withoutRetryHtml).toContain(
        'Terjadi kendala saat memproses permintaan. Silakan coba lagi.',
      );
      expect(withoutRetryHtml).not.toContain('Coba lagi');
    });

    test(`${label} prefers runError on failed runs and hides SSE connection title`, () => {
      const html = renderThread(isMobile, {
        runStatus: 'failed',
        runError: 'Provider AI gagal merespons.',
        streamError: 'Network error',
        onRetryRun: () => {},
      });

      expect(html).toContain('Respons agen gagal');
      expect(html).toContain('Provider AI gagal merespons.');
      expect(html).not.toContain('Koneksi pembaruan terganggu');
      expect(html).not.toContain('Network error');
    });

    test(`${label} shows SSE connection error alert when active run has streamError`, () => {
      const html = renderThread(isMobile, {
        runStatus: 'running',
        runError: null,
        streamError: 'Koneksi SSE terputus',
        onRetryStream: () => {},
      });

      expect(html).toContain('Koneksi pembaruan terganggu');
      expect(html).toContain('Koneksi SSE terputus');
      expect(html).toContain('Coba lagi');
      expect(html).not.toContain('Respons agen gagal');
      expect(html).toContain('chat-message-fade-in');
    });
  }
});

describe('chat error alert styling and fade-in transition classes', () => {
  test('ChatErrorAlert uses semantic soft destructive tokens, cursor-pointer, and 44px mobile tap target', () => {
    const html = renderToStaticMarkup(
      createElement(ChatErrorAlert, {
        title: 'Respons agen gagal',
        message: 'Terjadi kendala.',
        onRetry: () => {},
      }),
    );

    expect(html).toContain('bg-destructive-soft');
    expect(html).toContain('border-destructive-border');
    expect(html).toContain('text-destructive-soft-foreground');
    expect(html).toContain('cursor-pointer');
    expect(html).toContain('min-h-11');
    expect(html).toContain('md:min-h-8');
  });

  test('ChatSessionTitle forwards navbar-title-enter class for smooth title transition', () => {
    const html = renderToStaticMarkup(
      createElement(ChatSessionTitle, {
        title: 'Evaluasi stok kopi',
        conversationId: 'conv-1',
        className: 'navbar-title-enter',
      }),
    );

    expect(html).toContain('navbar-title-enter');
    expect(html).toContain('Evaluasi stok kopi');
  });

  test('ChatHeaderMobile applies navbar-title-enter to loaded title and skeleton when loading', () => {
    const loadedHtml = renderToStaticMarkup(
      createElement(ChatHeaderMobile, {
        activeConversation: {
          id: 'conv-1',
          title: 'Evaluasi stok kopi',
          status: 'active',
          mode: 'manual',
          created_at: SAMPLE_TIME,
          updated_at: SAMPLE_TIME,
        },
        messages: userOnlyMessages,
        runStatus: 'completed',
        detailLoading: false,
        isHistoryOpen: false,
        onOpenHistory: () => {},
        onNewConversation: () => {},
      }),
    );
    expect(loadedHtml).toContain('navbar-title-enter');
    expect(loadedHtml).toContain('Evaluasi stok kopi');

    const loadingHtml = renderToStaticMarkup(
      createElement(ChatHeaderMobile, {
        activeConversation: null,
        messages: [],
        runStatus: null,
        detailLoading: true,
        isHistoryOpen: false,
        onOpenHistory: () => {},
        onNewConversation: () => {},
      }),
    );
    expect(loadingHtml).toContain('Memuat judul percakapan');
    expect(loadingHtml).not.toContain('navbar-title-enter');
  });
});
