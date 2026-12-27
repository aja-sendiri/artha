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
    event: 'approval_approved',
    metadata: {},
    created_at: '2026-12-24T10:00:00.000Z',
    ...overrides,
  };
  expect(isAuditLogs({ items: [item] })).toBe(true);
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(AuditLogRow, { item })),
  );
}

describe('audit log row', () => {
  test('links draft events and shows the decision note', () => {
    const html = renderRow({ metadata: { decision_note: 'Harga sudah cocok' } });
    expect(html).toContain(`/approvals?draft=${DRAFT_ID}`);
    expect(html).toContain('Draf disetujui');
    expect(html).toContain('Harga sudah cocok');
  });

  test('shows the file name without a link for file events', () => {
    const html = renderRow({
      entity_type: 'context_file',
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
});
