import { AppException } from '../../exceptions/app-exception.js';
import {
  htmlToPlainText,
  isEmptyRichHtml,
  sanitizeEmailHtml,
} from '../../lib/email-rich-html.js';
import { validateStockActionPayload } from './approvals-payload.js';
import type {
  ActionDraftRowDto,
  ApprovalDraftContentDto,
  EditApprovalDto,
  EditApprovalItemDto,
} from './approvals.dto.js';

const PAYLOAD_TEXT_FIELDS = [
  'reference_no',
  'due_date',
  'message',
  'email_subject',
  'email_body',
] as const;

const PAYLOAD_HTML_FIELDS = [
  ['message_html', 'message'],
  ['email_body_html', 'email_body'],
] as const;

function setOrDelete(
  record: Record<string, unknown>,
  key: string,
  value: string | number | null | undefined,
): void {
  if (value === undefined) {
    return;
  }
  if (value === null || value === '') {
    delete record[key];
    return;
  }
  record[key] = value;
}

function applyItemEdit(
  rawItem: unknown,
  edit: EditApprovalItemDto,
  isAdjustment: boolean,
): Record<string, unknown> {
  if (typeof rawItem !== 'object' || rawItem === null || Array.isArray(rawItem)) {
    throw new AppException(400, 'Item yang diubah tidak ditemukan pada draf.');
  }
  const current: Record<string, unknown> = { ...rawItem };
  const next = { ...current };

  if (edit.name !== undefined) {
    if (current.product_id !== undefined && current.product_id !== null) {
      throw new AppException(400, 'Nama item yang terhubung ke produk tidak bisa diubah.');
    }
    next.name = edit.name;
    delete next.product_name;
  }
  setOrDelete(next, 'reason', edit.reason);

  if (edit.qty !== undefined) {
    if (isAdjustment) {
      next.delta_qty = edit.qty;
      delete next.qty;
    } else {
      if (edit.qty <= 0) {
        throw new AppException(400, 'Jumlah item harus lebih besar dari nol.');
      }
      next.qty = edit.qty;
    }
    delete next.quantity;
  }
  if (edit.unit_price !== undefined) {
    setOrDelete(next, 'unit_price', edit.unit_price);
    delete next.price;
  }

  const previousQty = current.qty ?? current.quantity;
  const previousPrice = current.unit_price ?? current.price;
  const nextQty = next.qty ?? next.quantity;
  const nextPrice = next.unit_price ?? next.price;
  if (
    String(previousQty ?? '') !== String(nextQty ?? '') ||
    String(previousPrice ?? '') !== String(nextPrice ?? '')
  ) {
    delete next.subtotal;
    delete next.total;
  }
  return next;
}

export function applyDraftEdit(
  row: ActionDraftRowDto,
  input: EditApprovalDto,
): { readonly content: ApprovalDraftContentDto; readonly changedFields: string[] } {
  const payload: Record<string, unknown> = { ...row.payload };
  for (const field of PAYLOAD_TEXT_FIELDS) {
    setOrDelete(payload, field, input[field]);
  }
  if (input.email_subject !== undefined) {
    delete payload.subject;
  }
  for (const [htmlField, textField] of PAYLOAD_HTML_FIELDS) {
    const rawHtml = input[htmlField];
    if (rawHtml === undefined) {
      if (input[textField] !== undefined) {
        delete payload[htmlField];
      }
      continue;
    }
    if (rawHtml === null || rawHtml.trim() === '') {
      delete payload[htmlField];
      continue;
    }
    const sanitized = sanitizeEmailHtml(rawHtml);
    if (isEmptyRichHtml(sanitized)) {
      delete payload[htmlField];
      continue;
    }
    payload[htmlField] = sanitized;
    if (
      input[textField] === undefined ||
      typeof payload[textField] !== 'string' ||
      payload[textField].trim() === ''
    ) {
      payload[textField] = htmlToPlainText(sanitized);
    }
  }

  const itemEdits = input.items ?? [];
  const removedItems = new Set(input.removed_items ?? []);
  if (itemEdits.length > 0 || removedItems.size > 0) {
    const items: unknown[] = Array.isArray(row.payload.items) ? [...row.payload.items] : [];
    for (const edit of itemEdits) {
      items[edit.index] = applyItemEdit(
        items[edit.index],
        edit,
        row.action_type === 'stock_adjustment',
      );
    }
    payload.items = items.filter((_, index) => !removedItems.has(index));
    if (Array.isArray(payload.items) && payload.items.length === 0) {
      throw new AppException(400, 'Draf harus memiliki minimal satu item.');
    }
  }

  const currentTotal = row.total_amount === null ? null : Number(row.total_amount);
  const totalAmount = input.total_amount === undefined ? currentTotal : input.total_amount;
  const changedFields = Object.keys({ ...row.payload, ...payload }).filter(
    (key) => JSON.stringify(row.payload[key]) !== JSON.stringify(payload[key]),
  );
  if (totalAmount !== currentTotal) {
    changedFields.push('total_amount');
  }
  if (changedFields.length > 0) {
    delete payload.details;
  }

  const title = input.title ?? row.title;
  const summary = input.summary === undefined ? row.summary : input.summary || null;
  if (title !== row.title) {
    changedFields.push('title');
  }
  if (summary !== row.summary) {
    changedFields.push('summary');
  }

  const validation = validateStockActionPayload(row.action_type, payload);
  if (!validation.ok) {
    throw new AppException(400, validation.executorError);
  }

  return { content: { title, summary, payload, total_amount: totalAmount }, changedFields };
}
