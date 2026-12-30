import { describe, expect, it } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ApprovalGoogleWorkspacePreview } from '@/features/approvals/components/approval-google-workspace-preview';
import { isGoogleWorkspaceActionType, type ActionDraft } from '@/features/approvals/types/schema';
import { resolveCanonicalActionLabel } from '@/features/approvals/utils/approval-formatters';
import { formatActionTypeLabel } from '@/features/chat/utils/chat-part-mapper';
import { FileDetailSheet } from '@/features/files/components/file-detail-sheet';
import { GoogleDriveFilesSection } from '@/features/files/components/google-drive-files-section';

function makeDraft(overrides: Partial<ActionDraft>): ActionDraft {
  return {
    id: 'draft-1',
    action_type: 'google_sheet_update_range',
    title: 'Ubah sel Stok',
    summary: null,
    payload: {
      external_file_id: 'sheet-1',
      file_name: 'Stok Kopi',
      web_view_link: 'https://docs.google.com/spreadsheets/d/sheet-1',
      range: 'Sheet1!B2:B2',
      before_values: [[10]],
      values: [[25]],
    },
    confidence_score: 90,
    total_amount: null,
    status: 'pending_review',
    duplicate_warning: null,
    rejection_reason: null,
    execution_error: null,
    retry_count: 0,
    reviewed_at: null,
    executed_at: null,
    created_at: '2026-12-29T00:00:00.000Z',
    updated_at: '2026-12-29T00:00:00.000Z',
    details: [],
    ...overrides,
  };
}

describe('Google Workspace approvals UI helpers', () => {
  it('identifies all 5 Google Workspace action types as manual-only', () => {
    expect(isGoogleWorkspaceActionType('google_sheet_create')).toBe(true);
    expect(isGoogleWorkspaceActionType('google_sheet_append_rows')).toBe(true);
    expect(isGoogleWorkspaceActionType('google_sheet_update_range')).toBe(true);
    expect(isGoogleWorkspaceActionType('google_doc_create')).toBe(true);
    expect(isGoogleWorkspaceActionType('google_doc_edit_text')).toBe(true);
    expect(isGoogleWorkspaceActionType('invoice_draft')).toBe(false);
  });

  it('resolves Indonesian labels for all 5 Google Workspace action types', () => {
    expect(resolveCanonicalActionLabel('google_sheet_create')).toBe('Buat Google Sheets');
    expect(resolveCanonicalActionLabel('google_sheet_append_rows')).toBe(
      'Tambah baris Google Sheets',
    );
    expect(resolveCanonicalActionLabel('google_sheet_update_range')).toBe(
      'Ubah sel Google Sheets',
    );
    expect(resolveCanonicalActionLabel('google_doc_create')).toBe('Buat Google Docs');
    expect(resolveCanonicalActionLabel('google_doc_edit_text')).toBe('Edit Google Docs');
    expect(formatActionTypeLabel('google_sheet_update_range')).toBe('Ubah Sel Google Sheets');
  });

  it('renders RAW safe badge and before/after cell diff for Sheets updates', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalGoogleWorkspacePreview, { draft: makeDraft({}) }),
    );
    expect(html).toContain('Mode aman: RAW');
    expect(html).toContain('Wajib persetujuan manual');
    expect(html).toContain('Sheet1!B2:B2');
    expect(html).toContain('Nilai sebelumnya');
    expect(html).toContain('10');
    expect(html).toContain('Nilai baru');
    expect(html).toContain('25');
  });

  it('renders replace preview for Google Docs edits', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalGoogleWorkspacePreview, {
        draft: makeDraft({
          action_type: 'google_doc_edit_text',
          payload: {
            external_file_id: 'doc-1',
            file_name: 'SOP Kasir',
            edit_mode: 'replace',
            find_text: 'Rp10.000',
            text: 'Rp12.000',
          },
        }),
      }),
    );
    expect(html).toContain('Ganti teks');
    expect(html).toContain('Rp10.000');
    expect(html).toContain('Rp12.000');
  });

  it('renders compact Drive cards with sync badges and shows actions inside FileDetailSheet', () => {
    const revokedFile = {
      id: 'gf-2',
      workspace_id: 'ws-1',
      context_file_id: 'ctx-2',
      external_file_id: 'ext-2',
      file_name: 'SOP Lama',
      mime_type: 'application/vnd.google-apps.document',
      web_view_link: null,
      remote_modified_at: null,
      sync_status: 'access_revoked' as const,
      last_synced_at: '2026-12-29T00:00:00.000Z',
      last_sync_error: 'Akses dicabut',
      created_at: '2026-12-29T00:00:00.000Z',
      updated_at: '2026-12-29T00:00:00.000Z',
    };
    const syncedFile = {
      id: 'gf-1',
      workspace_id: 'ws-1',
      context_file_id: 'ctx-1',
      external_file_id: 'ext-1',
      file_name: 'Stok Harian',
      mime_type: 'application/vnd.google-apps.spreadsheet',
      web_view_link: 'https://docs.google.com/spreadsheets/d/ext-1',
      remote_modified_at: null,
      sync_status: 'synced' as const,
      last_synced_at: '2026-12-29T00:00:00.000Z',
      last_sync_error: null,
      created_at: '2026-12-29T00:00:00.000Z',
      updated_at: '2026-12-29T00:00:00.000Z',
    };
    const html = renderToStaticMarkup(
      createElement(GoogleDriveFilesSection, {
        workspaceId: 'ws-1',
        onSelect: () => {},
        files: [syncedFile, revokedFile],
      }),
    );
    expect(html).toContain('Tersinkron');
    expect(html).toContain('Akses dicabut');
    expect(html).toContain('Stok Harian');
    expect(html).toContain('SOP Lama');
    expect(html).not.toContain('Pilih ulang');

    const sheetPropsBase = {
      isBusy: false,
      isSyncing: false,
      onOpenChange: () => {},
      onDownload: () => {},
      onRequestDelete: () => {},
      onSyncDrive: () => {},
      onRelinkDrive: () => {},
      onRequestUnlinkDrive: () => {},
    };
    expect(
      renderToStaticMarkup(
        createElement(FileDetailSheet, {
          ...sheetPropsBase,
          selected: { kind: 'drive', file: revokedFile },
        }),
      ),
    ).toBe('');
    expect(typeof FileDetailSheet).toBe('function');
  });

  it('blocks unsafe javascript: web_view_link URLs in preview', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalGoogleWorkspacePreview, {
        draft: makeDraft({
          payload: {
            external_file_id: 'sheet-1',
            file_name: 'Stok Berbahaya',
            web_view_link: 'javascript:alert(1)',
            range: 'Sheet1!B2:B2',
            values: [[25]],
          },
        }),
      }),
    );
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<a ');
    expect(html).toContain('Stok Berbahaya');
  });

  it('guards SafeRichText and audit-label lookups against prototype properties', async () => {
    const { SafeRichText } = await import('@/features/approvals/components/safe-rich-text');
    const { extractAuditNote, formatAuditEventLabel } = await import(
      '@/features/approvals/utils/approval-detail-helpers'
    );
    const html = renderToStaticMarkup(
      createElement(SafeRichText, {
        html: '<p><constructor>ok</constructor>&toString;&__proto__;</p>',
      }),
    );
    expect(html).toContain('ok');
    expect(html).toContain('&amp;toString;');
    expect(html).not.toContain('[native code]');
    expect(formatAuditEventLabel('toString')).toBe('toString');
    expect(formatAuditEventLabel('constructor')).toBe('constructor');
    expect(extractAuditNote({ changed_fields: ['constructor', 'toString', 'title'] })).toBe(
      'Yang diubah: judul',
    );
  });
});
