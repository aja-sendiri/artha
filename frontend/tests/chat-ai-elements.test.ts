import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ChatDraftCard } from '@/features/chat/components/chat-draft-card';
import { ChatPendingDraftDock } from '@/features/chat/components/chat-draft-dock';
import { ChatDraftStatusLine } from '@/features/chat/components/chat-draft-status-line';
import { ChatSuggestions } from '@/features/chat/components/chat-suggestions';
import { ChatThread } from '@/features/chat/components/chat-thread';
import { ChatThreadMobile } from '@/features/chat/components/chat-thread-mobile';
import { ChatTracePanel } from '@/features/chat/components/chat-trace-panel';
import { ChatTraceReasoning } from '@/features/chat/components/chat-trace-reasoning';
import type {
  ChatDraftSummary,
  ChatMessageResource,
  ChatTraceStep,
} from '@/features/chat/types/schema';

const SAMPLE_TIME = '2027-01-02T11:40:00.000Z';
const DRAFT_ID_1 = '11111111-1111-4111-8111-111111111111';
const DRAFT_ID_2 = '22222222-2222-4222-8222-222222222222';
const DRAFT_ID_3 = '33333333-3333-4333-8333-333333333333';

const assistantMessages: readonly ChatMessageResource[] = [
  {
    id: 'msg-a1',
    conversation_id: 'conv-1',
    role: 'assistant',
    content: 'Draf aksi sudah disiapkan.',
    parts: [{ type: 'text', text: 'Draf aksi sudah disiapkan.' }],
    context_files: [],
    created_at: SAMPLE_TIME,
  },
];

function makeDraft(overrides: Partial<ChatDraftSummary> = {}): ChatDraftSummary {
  return {
    draftId: DRAFT_ID_1,
    actionType: 'purchase_order_draft',
    title: 'PO Kopi Arabika',
    summary: 'Pesan 10 kg kopi dari pemasok aktif',
    status: 'pending_review',
    statusResolved: true,
    ...overrides,
  };
}

describe('ChatSuggestions', () => {
  test('renders Bahasa Indonesia operational prompts with scroll fade and mobile tap targets', () => {
    const html = renderToStaticMarkup(
      createElement(ChatSuggestions, {
        onSelect: () => undefined,
      }),
    );

    expect(html).toContain('Cek produk dengan stok menipis');
    expect(html).toContain('Ringkas draf yang menunggu persetujuan');
    expect(html).toContain('Buat draf purchase order dari daftar harga');
    expect(html).toContain('Cek email masuk terbaru di Gmail');
    expect(html).toContain('Buat rencana rekap penjualan mingguan');
    expect(html).toContain('scroll-fade-x');
    expect(html).toContain('no-scrollbar');
    expect(html).toContain('min-h-11');
    expect(html).toContain('sm:min-h-8');
    expect(html).toContain('cursor-pointer');
    expect(html).toContain('shrink-0');
    expect(html).not.toContain('\u2014');
  });

  test('renders nothing when suggestions list is empty and disables pills when requested', () => {
    expect(
      renderToStaticMarkup(
        createElement(ChatSuggestions, { onSelect: () => undefined, suggestions: [] }),
      ),
    ).toBe('');

    const disabledHtml = renderToStaticMarkup(
      createElement(ChatSuggestions, {
        onSelect: () => undefined,
        disabled: true,
        suggestions: ['Cek stok'],
      }),
    );
    expect(disabledHtml).toContain('disabled=""');
    expect(disabledHtml).toContain('disabled:pointer-events-auto');
    expect(disabledHtml).toContain('disabled:cursor-not-allowed');
  });
});

describe('ChatTraceReasoning and upgraded ChatTracePanel', () => {
  test('renders active shimmer reasoning state and completed labels', () => {
    const activeHtml = renderToStaticMarkup(
      createElement(ChatTraceReasoning, { entries: [], isActive: true }),
    );
    expect(activeHtml).toContain('Sedang berpikir...');
    expect(activeHtml).toContain('data-status="running"');

    const singleHtml = renderToStaticMarkup(
      createElement(ChatTraceReasoning, {
        entries: [{ step_number: 1, text: 'Baris 1\nBaris 2' }],
        defaultOpen: true,
      }),
    );
    expect(singleHtml).toContain('Catatan penalaran');
    expect(singleHtml).toContain('whitespace-pre-wrap break-words');
    expect(singleHtml).toContain('Baris 1\nBaris 2');

    const multiHtml = renderToStaticMarkup(
      createElement(ChatTraceReasoning, {
        entries: [
          { step_number: 1, text: 'Analisis awal' },
          { step_number: 2, text: 'Validasi akhir' },
        ],
        defaultOpen: true,
      }),
    );
    expect(multiHtml).toContain('Berpikir dalam 2 langkah');
    expect(multiHtml).toContain('Langkah 1');
    expect(multiHtml).toContain('Langkah 2');
  });

  test('renders CodeBlock destructive for failed steps and collapsible trigger for safe summaries', () => {
    const steps: readonly ChatTraceStep[] = [
      {
        id: 'tc-err',
        toolCallId: 'tc-err',
        toolName: 'read_google_sheet',
        stepNumber: 1,
        status: 'failed',
        latencyMs: 420,
        errorMessage: 'Spreadsheet tidak dapat diakses',
        resultSummary: null,
      },
      {
        id: 'tc-ok',
        toolCallId: 'tc-ok',
        toolName: 'read_products',
        stepNumber: 2,
        status: 'completed',
        latencyMs: 180,
        errorMessage: null,
        resultSummary: { count: 12 },
      },
    ];

    const html = renderToStaticMarkup(
      createElement(ChatTracePanel, {
        runStatus: 'running',
        runId: 'run-err',
        steps,
      }),
    );

    expect(html).toContain('data-slot="code-block"');
    expect(html).toContain('data-variant="destructive"');
    expect(html).toContain('data-size="sm"');
    expect(html).toContain('Spreadsheet tidak dapat diakses');
    expect(html).toContain('Daftar produk diperiksa');
    expect(html).toContain('data-slot="trace-collapsible-trigger"');

    const activeEmptyHtml = renderToStaticMarkup(
      createElement(ChatTracePanel, {
        runStatus: 'running',
        runId: 'run-live',
        steps: [],
      }),
    );
    expect(activeEmptyHtml).toContain('Sedang berpikir...');
    expect(activeEmptyHtml).toContain('data-status="running"');
  });
});

describe('ChatPendingDraftDock', () => {
  test('renders only pending_review drafts without Menunggu persetujuan badge and with stepper', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ChatPendingDraftDock, {
          drafts: [
            makeDraft({ draftId: DRAFT_ID_1, status: 'executed', title: 'Sudah selesai' }),
            makeDraft({ draftId: DRAFT_ID_2, status: 'pending_review', statusResolved: false, title: 'Belum pasti' }),
            makeDraft({ draftId: DRAFT_ID_1, status: 'pending_review', title: 'PO Pertama' }),
            makeDraft({ draftId: DRAFT_ID_3, status: 'pending_review', title: 'PO Kedua' }),
          ],
        }),
      ),
    );

    expect(html).toContain('PO Pertama');
    expect(html).toContain('1 dari 2');
    expect(html).toContain('aria-label="Draf sebelumnya"');
    expect(html).toContain('aria-label="Draf berikutnya"');
    expect(html).toContain('disabled:pointer-events-auto');
    expect(html).toContain('disabled:cursor-not-allowed');
    expect(html).toContain('size-11');
    expect(html).toContain('sm:size-7');
    expect(html).toContain('Izinkan sekali');
    expect(html).toContain('Izinkan sesi ini');
    expect(html).toContain('Selalu izinkan');
    expect(html).toContain('Tolak');
    expect(html).toContain('Buka di Persetujuan');
    expect(html).not.toContain('Menunggu persetujuan');
    expect(html).not.toContain('Sudah selesai');
    expect(html).not.toContain('Belum pasti');
  });

  test('hides session and always permissions for manual-only Google external actions', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ChatPendingDraftDock, {
          drafts: [
            makeDraft({
              draftId: DRAFT_ID_2,
              actionType: 'google_calendar_event_create',
              title: 'Rapat Pemasok',
            }),
          ],
        }),
      ),
    );

    expect(html).toContain('Rapat Pemasok');
    expect(html).toContain('Izinkan sekali');
    expect(html).toContain('Tolak');
    expect(html).not.toContain('Izinkan sesi ini');
    expect(html).not.toContain('Selalu izinkan');
    expect(html).not.toContain('1 dari');
    expect(html).not.toContain('Menunggu persetujuan');
  });

  test('returns empty markup when there are no resolved pending drafts', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ChatPendingDraftDock, {
          drafts: [
            makeDraft({ status: 'executed' }),
            makeDraft({ draftId: DRAFT_ID_2, statusResolved: false, status: 'pending_review' }),
          ],
        }),
      ),
    );
    expect(html).toBe('');
  });
});

describe('ChatDraftStatusLine and ChatDraftCard hidePendingBadge', () => {
  test('renders compact single-line status copy for decided and unresolved drafts', () => {
    const cases: readonly { draft: ChatDraftSummary; expected: string; hasLink: boolean }[] = [
      {
        draft: makeDraft({ status: 'approved', title: 'PO Kopi' }),
        expected: 'Draf disetujui &amp; dijalankan: PO Kopi',
        hasLink: true,
      },
      {
        draft: makeDraft({ status: 'executing', title: 'PO Kopi' }),
        expected: 'Draf disetujui &amp; dijalankan: PO Kopi',
        hasLink: true,
      },
      {
        draft: makeDraft({ status: 'executed', title: 'PO Kopi' }),
        expected: 'Draf selesai dijalankan: PO Kopi',
        hasLink: true,
      },
      {
        draft: makeDraft({ status: 'executed', autoApproved: true, title: 'PO Kopi' }),
        expected: 'Draf disetujui otomatis: PO Kopi',
        hasLink: true,
      },
      {
        draft: makeDraft({ status: 'autoApproved', title: 'PO Kopi' }),
        expected: 'Status draf: PO Kopi',
        hasLink: true,
      },
      {
        draft: makeDraft({ status: 'rejected', title: 'PO Kopi' }),
        expected: 'Draf ditolak: PO Kopi',
        hasLink: true,
      },
      {
        draft: makeDraft({
          status: 'failed',
          title: 'PO Kopi',
          executionError: 'Koneksi timeout',
        }),
        expected: 'Draf gagal dijalankan: PO Kopi',
        hasLink: true,
      },
      {
        draft: makeDraft({ statusResolved: false, status: 'pending_review', title: 'PO Kopi' }),
        expected: 'Memeriksa status draf...',
        hasLink: false,
      },
    ];

    for (const item of cases) {
      const html = renderToStaticMarkup(
        createElement(
          MemoryRouter,
          null,
          createElement(ChatDraftStatusLine, { draft: item.draft }),
        ),
      );
      expect(html).toContain(item.expected);
      expect(html).not.toContain('Menunggu persetujuan');
      if (item.hasLink) {
        expect(html).toContain(`/approvals?draft=${item.draft.draftId}`);
        expect(html).toContain('Lihat');
      } else {
        expect(html).not.toContain('<a ');
      }
      if (item.draft.executionError) {
        expect(html).toContain(item.draft.executionError);
      }
    }

    expect(
      renderToStaticMarkup(
        createElement(
          MemoryRouter,
          null,
          createElement(ChatDraftStatusLine, { draft: makeDraft({ status: 'pending_review' }) }),
        ),
      ),
    ).toBe('');
  });

  test('ChatDraftCard suppresses pending badge when hidePendingBadge is true and never flashes pending while unresolved', () => {
    const hiddenBadgeHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ChatDraftCard, {
          draft: makeDraft({ status: 'pending_review' }),
          hidePendingBadge: true,
        }),
      ),
    );
    expect(hiddenBadgeHtml).not.toContain('Menunggu persetujuan');
    expect(hiddenBadgeHtml).toContain('Izinkan sekali');

    const unresolvedHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ChatDraftCard, {
          draft: makeDraft({ statusResolved: false, status: 'pending_review' }),
        }),
      ),
    );
    expect(unresolvedHtml).toContain('Memeriksa status draf...');
    expect(unresolvedHtml).not.toContain('Menunggu persetujuan');
    expect(unresolvedHtml).not.toContain('Izinkan sekali');
  });

  test('ChatDraftCard fails closed on missing or blank actionType for persistent scope buttons', () => {
    for (const actionType of [null, '', '   ', 'google_calendar_event_create']) {
      const html = renderToStaticMarkup(
        createElement(
          MemoryRouter,
          null,
          createElement(ChatDraftCard, {
            draft: makeDraft({ actionType, status: 'pending_review' }),
          }),
        ),
      );
      expect(html).toContain('Izinkan sekali');
      expect(html).toContain('Tolak');
      expect(html).toContain('disabled:pointer-events-auto');
      expect(html).not.toContain('Izinkan sesi ini');
      expect(html).not.toContain('Selalu izinkan');
    }

    const allowedHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ChatDraftCard, {
          draft: makeDraft({ actionType: 'purchase_order_draft', status: 'pending_review' }),
        }),
      ),
    );
    expect(allowedHtml).toContain('Izinkan sesi ini');
    expect(allowedHtml).toContain('Selalu izinkan');
  });
});

describe('ChatThread and ChatThreadMobile hidePendingDraftsInStream compatibility', () => {
  for (const isMobile of [false, true]) {
    const label = isMobile ? 'ChatThreadMobile' : 'ChatThread';
    const ThreadComponent = isMobile ? ChatThreadMobile : ChatThread;

    const traceSteps: readonly ChatTraceStep[] = [
      {
        id: 'tc-draft',
        toolCallId: 'tc-draft',
        toolName: 'create_action_draft',
        stepNumber: 1,
        status: 'completed',
        latencyMs: 150,
        errorMessage: null,
        resultSummary: { draft_id: DRAFT_ID_1 },
      },
    ];

    test(`${label} keeps ChatDraftCard by default and switches to ChatDraftStatusLine when enabled`, () => {
      const drafts: readonly ChatDraftSummary[] = [
        makeDraft({ draftId: DRAFT_ID_1, status: 'pending_review', title: 'Draf Tertunda' }),
        makeDraft({ draftId: DRAFT_ID_2, status: 'executed', title: 'Draf Selesai' }),
        makeDraft({
          draftId: DRAFT_ID_3,
          status: 'pending_review',
          statusResolved: false,
          title: 'Draf Belum Dicek',
        }),
      ];

      const defaultHtml = renderToStaticMarkup(
        createElement(
          MemoryRouter,
          null,
          createElement(
            TooltipProvider,
            null,
            createElement(ThreadComponent, {
              workspaceId: 'ws-1',
              messages: assistantMessages,
              loading: false,
              error: null,
              onRetry: () => undefined,
              onRetryStream: () => undefined,
              runStatus: 'completed',
              traceSteps,
              latestDrafts: drafts,
              streamError: null,
              onDraftDecision: () => undefined,
            }),
          ),
        ),
      );
      expect(defaultHtml).toContain('Draf Tertunda');
      expect(defaultHtml).toContain('Izinkan sekali');
      expect(defaultHtml).toContain('Buka di Persetujuan');

      const dockedModeHtml = renderToStaticMarkup(
        createElement(
          MemoryRouter,
          null,
          createElement(
            TooltipProvider,
            null,
            createElement(ThreadComponent, {
              workspaceId: 'ws-1',
              messages: assistantMessages,
              loading: false,
              error: null,
              onRetry: () => undefined,
              onRetryStream: () => undefined,
              runStatus: 'completed',
              traceSteps,
              latestDrafts: drafts,
              hidePendingDraftsInStream: true,
              streamError: null,
              onDraftDecision: () => undefined,
            }),
          ),
        ),
      );
      expect(dockedModeHtml).not.toContain('Draf Tertunda');
      expect(dockedModeHtml).not.toContain('Izinkan sekali');
      expect(dockedModeHtml).not.toContain('Menunggu persetujuan');
      expect(dockedModeHtml).toContain('Draf selesai dijalankan: Draf Selesai');
      expect(dockedModeHtml).toContain('Memeriksa status draf...');
    });
  }
});
