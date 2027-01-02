import { describe, expect, test } from 'bun:test';
import { buildContactEmail } from '../../src/jobs/handlers/send-email.content.js';
import { renderEmailHtml, renderPersonalEmailHtml } from '../../src/lib/email-layout.js';
import {
  htmlToPlainText,
  isEmptyRichHtml,
  sanitizeEmailHref,
  sanitizeEmailHtml,
  styleEmailRichHtml,
  stylePersonalEmailRichHtml,
} from '../../src/lib/email-rich-html.js';
import { applyDraftEdit } from '../../src/modules/approvals/approvals.edit.js';
import type { ActionDraftRowDto } from '../../src/modules/approvals/approvals.dto.js';

const BASE_DRAFT: ActionDraftRowDto = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  workspace_id: '33333333-3333-4333-8333-333333333333',
  action_type: 'followup_message',
  title: 'Pesan ke pemasok',
  summary: null,
  payload: { message: 'Halo lama', channel: 'email' },
  confidence_score: 90,
  total_amount: null,
  status: 'pending_review',
  idempotency_key: 'k-1',
  duplicate_warning: null,
  reviewed_at: null,
  executed_at: null,
  created_at: '2026-12-30T00:00:00.000Z',
  updated_at: '2026-12-30T00:00:00.000Z',
};

describe('email rich HTML sanitizer & renderer', () => {
  test('strips dangerous tags, scripts, styles, event handlers, and unsafe URLs', () => {
    const dirty = [
      '<p onclick="alert(1)" style="color:red">Halo <b>Dico</b> <i>testing</i> <u>ok</u></p>',
      '<script>alert("xss")</script>',
      '<style>body{display:none}</style>',
      '<iframe src="https://evil.test">secret</iframe>',
      '<img src="x" onerror="alert(1)">',
      '<p><a href="javascript:alert(1)">klik jahat</a></p>',
      '<p><a href="&#106;avascript:alert(1)">encoded jahat</a></p>',
      '<p><a href="https://artha.id/invoice" onclick="evil()">lihat tagihan</a></p>',
      '<ul><li>Item 1</li><li>Item 2</li></ul>',
    ].join('');

    const clean = sanitizeEmailHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('alert(');
    expect(clean).not.toContain('<style');
    expect(clean).not.toContain('<iframe');
    expect(clean).not.toContain('<img');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('style=');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('<strong>Dico</strong>');
    expect(clean).toContain('<em>testing</em>');
    expect(clean).toContain('<u>ok</u>');
    expect(clean).toContain('klik jahat');
    expect(clean).toContain('<a href="https://artha.id/invoice" target="_blank" rel="noopener noreferrer">lihat tagihan</a>');
    expect(clean).toContain('<ul><li>Item 1</li><li>Item 2</li></ul>');
  });

  test('validates href protocols strictly', () => {
    expect(sanitizeEmailHref('https://contoh.id')).toBe('https://contoh.id');
    expect(sanitizeEmailHref('http://contoh.id')).toBe('http://contoh.id');
    expect(sanitizeEmailHref('mailto:halo@contoh.id')).toBe('mailto:halo@contoh.id');
    expect(sanitizeEmailHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeEmailHref('data:text/html,<h1>x</h1>')).toBeNull();
    expect(sanitizeEmailHref('//evil.test')).toBeNull();
  });

  test('converts rich HTML to plain text, detects empty HTML, and injects inline email styles', () => {
    const html = '<p>Halo <strong>Dico</strong></p><ul><li>Kopi 2 kg</li></ul><a href="https://artha.id">Cek</a>';
    expect(htmlToPlainText(html)).toBe('Halo Dico\n- Kopi 2 kg\n\nCek');
    expect(isEmptyRichHtml('<p><br></p>')).toBe(true);
    const systemStyled = styleEmailRichHtml(html);
    expect(systemStyled).toContain('class="artha-copy"');
    expect(systemStyled).toContain('class="artha-link"');
    expect(systemStyled).toContain('color:#115ab2');
    const personalStyled = stylePersonalEmailRichHtml(html);
    expect(personalStyled).toContain('color:#202124');
    expect(personalStyled).toContain('color:#1155cc');
  });

  test('renders richHtml plainly in personal emails and inside card layout for system emails', () => {
    const systemRendered = renderEmailHtml({
      sender: 'Artha',
      badge: 'Notifikasi',
      title: 'Email terkirim',
      text: 'Halo Dico',
      richHtml: '<p>Halo <strong>Dico</strong></p><script>bad()</script>',
    });
    expect(systemRendered).toContain('<strong>Dico</strong>');
    expect(systemRendered).toContain('Notifikasi otomatis dari Artha.');
    expect(systemRendered).toContain('artha-logo.png');
    expect(systemRendered).toContain('artha-card');
    expect(systemRendered).not.toContain('<script');

    const personalRendered = renderPersonalEmailHtml({
      title: 'Dari Budi Santoso',
      text: 'Halo Dico',
      richHtml: '<p>Halo <strong>Dico</strong></p><script>bad()</script>',
    });
    expect(personalRendered).toContain('<strong>Dico</strong>');
    expect(personalRendered).not.toContain('<script');
    expect(personalRendered).not.toContain('artha-logo.png');
    expect(personalRendered).not.toContain('artha-card');
    expect(personalRendered).not.toContain('melalui Artha.');

    const followup = buildContactEmail({
      action_type: 'followup_message',
      title: 'Tagihan sudah terbit',
      workspace_name: 'Workspace Utama',
      owner_name: 'Budi Santoso',
      contact_name: 'Dico',
      total_amount: null,
      payload: {
        message: 'Halo Dico, tagihan sudah terbit.',
        message_html: '<p>Halo <strong>Dico</strong>, tagihan sudah terbit.</p>',
      },
    });
    expect(followup?.subject).toBe('Tagihan sudah terbit');
    expect(followup?.text).toBe('Halo Dico, tagihan sudah terbit.');
    expect(followup?.html).toContain('<strong>Dico</strong>');
    expect(followup?.html).not.toContain('Workspace Utama');
    expect(followup?.html).not.toContain('artha-logo.png');

    const poEmail = buildContactEmail({
      action_type: 'purchase_order_draft',
      workspace_name: 'Workspace Utama',
      owner_name: 'Budi Santoso',
      contact_name: 'Dico',
      total_amount: 100000,
      payload: {
        items: [{ name: 'Kopi', qty: 2, unit_price: 50000 }],
        email_body: 'Mohon kirim segera.',
        email_body_html: '<p>Mohon <em>kirim segera</em>.</p>',
      },
    });
    expect(poEmail?.text).toBe('Mohon kirim segera.');
    expect(poEmail?.html).toContain('<em>kirim segera</em>');
    expect(poEmail?.html).not.toContain('artha-logo.png');
  });

  test('sanitizes message_html and email_body_html inside applyDraftEdit', () => {
    const edited = applyDraftEdit(BASE_DRAFT, {
      expected_updated_at: BASE_DRAFT.updated_at,
      message: 'Halo Dico',
      message_html: '<p>Halo <b>Dico</b></p><script>x()</script>',
    });
    expect(edited.content.payload.message).toBe('Halo Dico');
    expect(edited.content.payload.message_html).toBe('<p>Halo <strong>Dico</strong></p>');

    const cleared = applyDraftEdit(
      { ...BASE_DRAFT, payload: { message: 'Halo Dico', message_html: '<p>Halo</p>' } },
      {
        expected_updated_at: BASE_DRAFT.updated_at,
        message: 'Halo Dico',
        message_html: '<p><br></p>',
      },
    );
    expect('message_html' in cleared.content.payload).toBe(false);

    const partialMessageUpdate = applyDraftEdit(
      { ...BASE_DRAFT, payload: { message: 'Halo lama', message_html: '<p><strong>Lama</strong></p>' } },
      {
        expected_updated_at: BASE_DRAFT.updated_at,
        message: 'Halo baru polos',
      },
    );
    expect(partialMessageUpdate.content.payload.message).toBe('Halo baru polos');
    expect('message_html' in partialMessageUpdate.content.payload).toBe(false);

    const partialEmailBodyUpdate = applyDraftEdit(
      {
        ...BASE_DRAFT,
        action_type: 'purchase_order_draft',
        payload: {
          items: [{ name: 'Kopi', qty: 1, unit_price: 10000 }],
          email_body: 'Lama',
          email_body_html: '<p><em>Lama</em></p>',
        },
      },
      {
        expected_updated_at: BASE_DRAFT.updated_at,
        email_body: 'Baru polos',
      },
    );
    expect(partialEmailBodyUpdate.content.payload.email_body).toBe('Baru polos');
    expect('email_body_html' in partialEmailBodyUpdate.content.payload).toBe(false);

    const htmlOnlyMessageUpdate = applyDraftEdit(
      { ...BASE_DRAFT, payload: { message: 'Teks lama', message_html: '<p>Teks lama</p>' } },
      {
        expected_updated_at: BASE_DRAFT.updated_at,
        message_html: '<p>Teks <strong>baru</strong></p>',
      },
    );
    expect(htmlOnlyMessageUpdate.content.payload.message_html).toBe(
      '<p>Teks <strong>baru</strong></p>',
    );
    expect(htmlOnlyMessageUpdate.content.payload.message).toBe('Teks baru');
  });
});
