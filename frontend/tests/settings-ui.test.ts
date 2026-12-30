import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { AuditLogRow } from '@/features/settings/components/audit-log-row';
import { isAuditLogs, type AuditLogs } from '@/features/settings/types/schema';

const DRAFT_ID = '11111111-2222-4333-8444-555555555555';

function renderRow(overrides: Partial<AuditLogs['items'][number]>): string {
  const item = {
    id: '20000000-0000-4000-8000-000000000001',
    entity_type: 'action_draft',
    entity_id: DRAFT_ID,
    draft_title: 'PO Kopi Fiktif',
    event: 'approval_approved',
    metadata: {},
    created_at: '2026-12-24T10:00:00.000Z',
    ...overrides,
  };
  expect(isAuditLogs({ items: [item] })).toBe(true);
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(AuditLogRow, { item, onSelect: () => {} }),
    ),
  );
}

describe('audit log row', () => {
  test('renders clickable row with label and decision note for AuditLogDetailSheet', () => {
    const html = renderRow({ metadata: { decision_note: 'Harga sudah cocok' } });
    expect(html).toContain('<button');
    expect(html).toContain('Draf disetujui');
    expect(html).toContain('Harga sudah cocok');
  });

  test('shows the draft title and drops the link once the draft is gone', () => {
    expect(renderRow({})).toContain('PO Kopi Fiktif');
    const gone = renderRow({ draft_title: null });
    expect(gone).toContain('Draf sudah dihapus');
    expect(gone).not.toContain('<a ');
    expect(
      renderRow({
        event: 'approval_deleted',
        draft_title: null,
        metadata: { title: 'PO Lama' },
      }),
    ).toContain('PO Lama');
  });

  test('tells automatic approval, permissions, edits and revoked access apart', () => {
    const auto = renderRow({ metadata: { auto_approved: true, mode: 'allow' } });
    expect(auto).toContain('Draf disetujui otomatis');
    expect(auto).toContain('mode Izinkan');
    expect(renderRow({ metadata: { permission_scope: 'always' } })).toContain('selalu diizinkan');
    expect(
      renderRow({
        event: 'approval_edited',
        metadata: { changed_fields: ['items', 'total_amount', 'subtotal'] },
      }),
    ).toContain('Yang diubah: item, total<');
    const revoked = renderRow({
      entity_type: 'workspace',
      event: 'policy_revoked',
      draft_title: null,
      metadata: { action_type: 'record_sale' },
    });
    expect(revoked).toContain('Izin otomatis dicabut');
    expect(revoked).toContain('Catat penjualan');
  });

  test('shows the file name without a link for file events', () => {
    const html = renderRow({
      entity_type: 'context_file',
      draft_title: null,
      event: 'context_file_deleted',
      metadata: { file_name: 'nota.pdf' },
    });
    expect(html).toContain('Berkas dihapus');
    expect(html).toContain('nota.pdf');
    expect(html).not.toContain('<a ');
  });

  test('marks failed events as a problem', () => {
    expect(renderRow({ event: 'email_failed' })).toContain('text-destructive');
    expect(renderRow({ event: 'email_sent' })).not.toContain('text-destructive');
  });

  test('audit log subject resolution falls back from empty metadata.title to metadata.name', async () => {
    const { resolveAuditLogSubject } = await import(
      '@/features/settings/utils/audit-log-helpers'
    );
    expect(
      resolveAuditLogSubject({
        draft_title: null,
        metadata: { name: 'Kopi Arabika' },
      }),
    ).toBe('Kopi Arabika');
    expect(
      resolveAuditLogSubject({
        draft_title: null,
        metadata: { title: '   ', name: 'Gula Aren' },
      }),
    ).toBe('Gula Aren');
  });
});
