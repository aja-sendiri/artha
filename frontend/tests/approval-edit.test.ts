import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { plainTextToRichHtml, sanitizeLinkHref } from '../src/components/custom/rich-text-utils';
import { ApprovalPayloadPreview } from '../src/features/approvals/components/approval-payload-preview';
import { SafeRichText } from '../src/features/approvals/components/safe-rich-text';
import type { ActionDraft } from '../src/features/approvals/types/schema';
import {
  buildApprovalEditBody,
  getApprovalEditFields,
  removeApprovalEditItem,
  toApprovalEditForm,
  updateApprovalEditItem,
} from '../src/features/approvals/utils/approval-edit';
import { parsePayloadPreview } from '../src/features/approvals/utils/approval-formatters';

const DRAFT: ActionDraft = {
  id: '11111111-1111-4111-8111-111111111111',
  action_type: 'purchase_order_draft',
  action_label: 'Draf pesanan (PO)',
  title: 'PO Gula',
  summary: null,
  confidence_score: 90,
  total_amount: 315000,
  details: [],
  status: 'pending_review',
  duplicate_warning: null,
  created_at: '2026-12-22T07:00:00.000Z',
  updated_at: '2026-12-22T07:00:00.123456+00:00',
  payload: {
    items: [
      'tidak valid',
      { name: 'Gula', quantity: '20', price: 10000 },
      { name: 'Susu', product_id: 'p-1', qty: 5, unit_price: 20000 },
    ],
  },
};

describe('approval edit form', () => {
  test('keeps stored item indexes and shifts the total by the item difference', () => {
    let form = toApprovalEditForm(DRAFT);
    expect(form.items.map((item) => [item.index, item.canRename])).toEqual([
      [1, true],
      [2, false],
    ]);

    form = updateApprovalEditItem(form, 1, { qty: '' });
    expect(form.total).toBe('115000');
    form = updateApprovalEditItem(form, 1, { qty: '15' });
    expect(form.total).toBe('265000');
    form = removeApprovalEditItem(form, 2);
    expect(form.total).toBe('165000');

    expect(buildApprovalEditBody(DRAFT, form)).toEqual({
      expected_updated_at: DRAFT.updated_at,
      title: 'PO Gula',
      summary: '',
      total_amount: 165000,
      reference_no: '',
      due_date: '',
      items: [{ index: 1, name: 'Gula', qty: 15, unit_price: 10000 }],
      removed_items: [2],
    });
  });

  test('sends stock deltas and reasons without monetary fields', () => {
    const draft: ActionDraft = {
      ...DRAFT,
      action_type: 'stock_adjustment',
      total_amount: null,
      payload: { items: [{ product_id: 'p-1', delta_qty: -3, reason: 'Rusak' }] },
    };
    expect(buildApprovalEditBody(draft, toApprovalEditForm(draft))).toEqual({
      expected_updated_at: draft.updated_at,
      title: 'PO Gula',
      summary: '',
      items: [{ index: 0, qty: -3, reason: 'Rusak' }],
    });
  });

  test('carries message_html and email_body_html cleanly and hides them from fallbackEntries', () => {
    const draft: ActionDraft = {
      ...DRAFT,
      action_type: 'followup_message',
      total_amount: null,
      payload: {
        channel: 'email',
        message: 'Halo Dico',
        message_html: '<p>Halo <strong>Dico</strong></p>',
      },
    };
    const form = toApprovalEditForm(draft);
    expect(form.messageHtml).toBe('<p>Halo <strong>Dico</strong></p>');
    expect(buildApprovalEditBody(draft, form)).toEqual({
      expected_updated_at: draft.updated_at,
      title: 'PO Gula',
      summary: '',
      message: 'Halo Dico',
      message_html: '<p>Halo <strong>Dico</strong></p>',
    });

    const preview = parsePayloadPreview(draft.payload);
    expect(preview.messageHtml).toBe('<p>Halo <strong>Dico</strong></p>');
    expect(preview.fallbackEntries).toEqual([]);
  });

  test('renders email_body_html via SafeRichText on PO drafts and hides raw email_body from fallbackEntries', () => {
    const draft: ActionDraft = {
      ...DRAFT,
      payload: {
        items: [{ name: 'Kopi', qty: 2, unit_price: 50000 }],
        email_subject: 'PO Kopi',
        email_body: 'Mohon kirim segera.',
        email_body_html: '<p>Mohon <strong>kirim segera</strong>.</p>',
      },
    };
    const preview = parsePayloadPreview(draft.payload);
    expect(preview.emailBody).toBe('Mohon kirim segera.');
    expect(preview.emailBodyHtml).toBe('<p>Mohon <strong>kirim segera</strong>.</p>');
    expect(preview.fallbackEntries.map((entry) => entry.key)).not.toContain('email_body');
    expect(preview.fallbackEntries.map((entry) => entry.key)).not.toContain('email_body_html');

    const html = renderToStaticMarkup(createElement(ApprovalPayloadPreview, { draft }));
    expect(html).toContain('Isi email');
    expect(html).toContain('<strong>kirim segera</strong>');
  });

  test('exposes editable email subject on email drafts even when payload omits it', () => {
    const emailFollowup: ActionDraft = {
      ...DRAFT,
      action_type: 'followup_message',
      total_amount: null,
      payload: { channel: 'email', message: 'Halo Dico' },
    };
    expect(getApprovalEditFields(emailFollowup).hasEmailSubject).toBe(true);
    expect(getApprovalEditFields(DRAFT).hasEmailSubject).toBe(true);

    const whatsappFollowup: ActionDraft = {
      ...emailFollowup,
      payload: { channel: 'whatsapp', message: 'Halo Dico' },
    };
    expect(getApprovalEditFields(whatsappFollowup).hasEmailSubject).toBe(false);

    const editedForm = { ...toApprovalEditForm(emailFollowup), emailSubject: 'Subjek Baru' };
    expect(buildApprovalEditBody(emailFollowup, editedForm).email_subject).toBe('Subjek Baru');

    const storedDraft: ActionDraft = {
      ...emailFollowup,
      payload: { channel: 'email', message: 'Halo Dico', email_subject: 'Lama' },
    };
    const clearedForm = { ...toApprovalEditForm(storedDraft), emailSubject: '' };
    expect(buildApprovalEditBody(storedDraft, clearedForm).email_subject).toBe('');
  });

  test('converts plain text to escaped HTML paragraphs and validates link URLs', () => {
    expect(plainTextToRichHtml('Baris 1\nBaris 2\n\nParagraf <2>')).toBe(
      '<p>Baris 1<br>Baris 2</p><p>Paragraf &lt;2&gt;</p>',
    );
    expect(sanitizeLinkHref('contoh.id')).toBe('https://contoh.id');
    expect(sanitizeLinkHref('mailto:halo@contoh.id')).toBe('mailto:halo@contoh.id');
    expect(sanitizeLinkHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeLinkHref('//evil.test')).toBeNull();
  });

  test('SafeRichText renders safe formatting and strips XSS vectors without dangerouslySetInnerHTML', () => {
    const html = renderToStaticMarkup(
      createElement(SafeRichText, {
        html: '<p>Halo <strong>Dico</strong> <em>test</em> <u>ok</u></p><script>alert(1)</script><a href="javascript:alert(2)">bad</a><a href="https://artha.id">Artha</a><ul><li>Satu</li></ul>',
      }),
    );
    expect(html).toContain('<strong>Dico</strong>');
    expect(html).toContain('<em>test</em>');
    expect(html).toContain('<u>ok</u>');
    expect(html).toContain('<ul><li>Satu</li></ul>');
    expect(html).toContain('href="https://artha.id"');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('javascript:');
  });
});
