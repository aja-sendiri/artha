import { describe, expect, test } from 'bun:test';
import type { ActionDraft } from '../src/features/approvals/types/schema';
import {
  buildApprovalEditBody,
  removeApprovalEditItem,
  toApprovalEditForm,
  updateApprovalEditItem,
} from '../src/features/approvals/utils/approval-edit';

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
});
