import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ApprovalGoogleCalendarPreview } from '@/features/approvals/components/approval-google-calendar-preview';
import { ApprovalToolbar } from '@/features/approvals/components/approval-toolbar';
import {
  isGoogleCalendarActionType,
  isManualOnlyExternalActionType,
  type ActionDraft,
} from '@/features/approvals/types/schema';
import { formatAuditEventLabel } from '@/features/approvals/utils/approval-detail-helpers';
import { canEditApprovalDraft } from '@/features/approvals/utils/approval-edit';
import { resolveCanonicalActionLabel } from '@/features/approvals/utils/approval-formatters';
import {
  extractDraftSummaries,
  formatActionTypeLabel,
  getToolStepLabel,
} from '@/features/chat/utils/chat-part-mapper';

const SAMPLE_DRAFT: ActionDraft = {
  id: '00000000-0000-4000-8000-000000000099',
  action_type: 'google_calendar_event_create',
  action_label: 'Buat jadwal Google Calendar',
  title: 'Pengingat restock kopi',
  summary: 'Jadwalkan pengecekan stok biji kopi',
  confidence_score: 90,
  total_amount: null,
  details: [],
  status: 'pending_review',
  duplicate_warning: null,
  created_at: '2026-12-31T01:00:00.000Z',
  updated_at: '2026-12-31T01:00:00.000Z',
  payload: {
    calendar_id: 'primary',
    time_zone: 'Asia/Jakarta',
    summary: 'Restock Biji Kopi Arabika',
    description: 'Hubungi pemasok sebelum jam 11.00',
    location: 'Gudang Utama',
    start_date_time: '2027-01-02T09:00:00+07:00',
    end_date_time: '2027-01-02T10:00:00+07:00',
  },
};

describe('google calendar approvals and chat mapping', () => {
  test('marks Calendar action types as manual-only external actions', () => {
    expect(isGoogleCalendarActionType('google_calendar_event_create')).toBe(true);
    expect(isGoogleCalendarActionType('google_calendar_event_update')).toBe(true);
    expect(isGoogleCalendarActionType('followup_message')).toBe(false);
    expect(isManualOnlyExternalActionType('google_calendar_event_create')).toBe(true);
    expect(isManualOnlyExternalActionType('google_sheet_append_rows')).toBe(true);
    expect(isManualOnlyExternalActionType('record_sale')).toBe(false);
  });

  test('renders Calendar preview in Indonesian with WIB timestamp and manual badges', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalGoogleCalendarPreview, { draft: SAMPLE_DRAFT }),
    );
    expect(html).toContain('Restock Biji Kopi Arabika');
    expect(html).toContain('WIB');
    expect(html).toContain('Gudang Utama');
    expect(html).toContain('Kalender utama');
    expect(html).toContain('Wajib persetujuan manual');
    expect(html).toContain('Tanpa undangan otomatis');
  });

  test('maps Calendar and Telegram audit labels, action labels, and draft tool summaries', () => {
    expect(resolveCanonicalActionLabel('google_calendar_event_create')).toBe(
      'Buat jadwal Google Calendar',
    );
    expect(formatActionTypeLabel('google_calendar_event_update')).toBe(
      'Ubah Jadwal Google Calendar',
    );
    expect(formatAuditEventLabel('google_calendar_connected')).toBe('Google Calendar dihubungkan');
    expect(formatAuditEventLabel('telegram_connected')).toBe('Telegram dihubungkan');
    expect(formatAuditEventLabel('telegram_disconnected')).toBe('Telegram diputuskan');
    expect(getToolStepLabel('read_google_calendar_events', 'completed')).toBe(
      'Jadwal kalender dibaca',
    );

    const summaries = extractDraftSummaries([
      {
        id: 'step-1',
        toolCallId: 'tc-1',
        toolName: 'draft_google_calendar_event_create',
        stepNumber: 1,
        status: 'completed',
        latencyMs: 120,
        errorMessage: null,
        resultSummary: {
          draft_id: SAMPLE_DRAFT.id,
          action_type: 'google_calendar_event_create',
          title: 'Pengingat restock kopi',
          status: 'pending_review',
        },
      },
    ]);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.draftId).toBe(SAMPLE_DRAFT.id);
    expect(summaries[0]?.actionType).toBe('google_calendar_event_create');
  });

  test('disables ApprovalEditForm on manual-only Google drafts and exposes Calendar filter labels', () => {
    expect(canEditApprovalDraft(SAMPLE_DRAFT)).toBe(false);
    expect(
      canEditApprovalDraft({ ...SAMPLE_DRAFT, action_type: 'google_sheet_append_rows' }),
    ).toBe(false);
    expect(canEditApprovalDraft({ ...SAMPLE_DRAFT, action_type: 'record_sale' })).toBe(true);
    expect(
      canEditApprovalDraft({ ...SAMPLE_DRAFT, action_type: 'record_sale', status: 'executed' }),
    ).toBe(false);

    const toolbarCreateHtml = renderToStaticMarkup(
      createElement(ApprovalToolbar, {
        actionTypeFilter: 'google_calendar_event_create',
        onActionTypeFilterChange: () => {},
        searchQuery: '',
        onSearchQueryChange: () => {},
      }),
    );
    expect(toolbarCreateHtml).toContain('Buat jadwal Google Calendar');

    const badZoneHtml = renderToStaticMarkup(
      createElement(ApprovalGoogleCalendarPreview, {
        draft: {
          ...SAMPLE_DRAFT,
          payload: { ...SAMPLE_DRAFT.payload, time_zone: 'Invalid/NonExistent' },
        },
      }),
    );
    expect(badZoneHtml).toContain('WIB');
  });
});
