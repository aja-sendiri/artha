import { z } from 'zod';
import type { ActionDraft, ApprovalActionType, ApprovalRiskLevel } from '@/features/approvals/types/schema';

export const ACTION_TYPE_DISPLAY_LABELS: Record<ApprovalActionType, string> = {
  record_purchase: 'Catat pembelian',
  record_sale: 'Catat penjualan',
  stock_adjustment: 'Penyesuaian stok',
  purchase_order_draft: 'Draf pesanan (PO)',
  invoice_draft: 'Draf invoice',
  followup_message: 'Tindak lanjut tagihan',
  google_sheet_create: 'Buat Google Sheets',
  google_sheet_append_rows: 'Tambah baris Google Sheets',
  google_sheet_update_range: 'Ubah sel Google Sheets',
  google_doc_create: 'Buat Google Docs',
  google_doc_edit_text: 'Edit Google Docs',
  google_calendar_event_create: 'Buat jadwal Google Calendar',
  google_calendar_event_update: 'Ubah jadwal Google Calendar',
};

export function resolveCanonicalActionLabel(actionType: string): string {
  switch (actionType) {
    case 'record_purchase':
    case 'record_sale':
    case 'stock_adjustment':
    case 'purchase_order_draft':
    case 'invoice_draft':
    case 'followup_message':
    case 'google_sheet_create':
    case 'google_sheet_append_rows':
    case 'google_sheet_update_range':
    case 'google_doc_create':
    case 'google_doc_edit_text':
    case 'google_calendar_event_create':
    case 'google_calendar_event_update':
      return ACTION_TYPE_DISPLAY_LABELS[actionType];
    default:
      return 'Aksi lainnya';
  }
}

const uuidSchema = z.uuid();

const numericFieldSchema = z
  .union([z.number(), z.string()])
  .transform((value) => {
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  })
  .nullable()
  .optional();

const stringFieldSchema = z.string().trim().min(1).nullable().optional();

export const payloadItemSchema = z.object({
  name: stringFieldSchema,
  product_name: stringFieldSchema,
  sku: stringFieldSchema,
  product_id: stringFieldSchema,
  qty: numericFieldSchema,
  quantity: numericFieldSchema,
  delta_qty: numericFieldSchema,
  unit: stringFieldSchema,
  unit_price: numericFieldSchema,
  price: numericFieldSchema,
  subtotal: numericFieldSchema,
  total: numericFieldSchema,
  reason: stringFieldSchema,
});

export type ParsedPayloadItem = z.infer<typeof payloadItemSchema>;

export interface ParsedApprovalPayload {
  readonly referenceNo: string | null;
  readonly contactName: string | null;
  readonly dueDate: string | null;
  readonly recipient: string | null;
  readonly channel: string | null;
  readonly message: string | null;
  readonly messageHtml: string | null;
  readonly emailSubject: string | null;
  readonly emailBody: string | null;
  readonly emailBodyHtml: string | null;
  readonly items: readonly ParsedPayloadItem[];
  readonly fallbackEntries: ReadonlyArray<{ readonly key: string; readonly value: string }>;
}

const KNOWN_PREVIEW_KEYS = new Set([
  'reference_no',
  'contact_name',
  'vendor_name',
  'supplier_name',
  'customer_name',
  'due_date',
  'recipient',
  'to',
  'channel',
  'message',
  'message_html',
  'email_subject',
  'subject',
  'email_body',
  'email_body_html',
  'items',
  'action_label',
  'details',
]);

export const RISK_BADGE_CONFIG: Record<
  ApprovalRiskLevel,
  { readonly label: string; readonly className: string }
> = {
  low: {
    label: 'Risiko Rendah',
    className:
      'border-success-border bg-success-soft text-success-soft-foreground',
  },
  medium: {
    label: 'Risiko Sedang',
    className:
      'border-warning-border bg-warning-soft text-warning-soft-foreground',
  },
  high: {
    label: 'Risiko Tinggi',
    className:
      'border-destructive-border bg-destructive-soft text-destructive-soft-foreground',
  },
};

export function isValidDraftUuid(value: string | null | undefined): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  return uuidSchema.safeParse(value.trim()).success;
}

export function formatRupiahId(amount: number): string {
  return `Rp${new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function formatTimestampId(value: string | null | undefined): string {
  if (value === null || value === undefined || value.trim() === '') {
    return '-';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function readFirstString(
  record: Record<string, unknown>,
  keys: readonly string[],
): string | null {
  for (const key of keys) {
    const raw = record[key];
    if (typeof raw === 'string' && raw.trim() !== '') {
      return raw.trim();
    }
  }
  return null;
}

function formatFallbackValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '-';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function parsePayloadPreview(
  payload: Record<string, unknown> | undefined,
): ParsedApprovalPayload {
  const safePayload = payload ?? {};
  const rawItems = safePayload.items;
  const items: ParsedPayloadItem[] = [];

  if (Array.isArray(rawItems)) {
    for (const entry of rawItems) {
      const parsed = payloadItemSchema.safeParse(entry);
      if (parsed.success) {
        items.push(parsed.data);
      }
    }
  }

  const fallbackEntries: Array<{ readonly key: string; readonly value: string }> = [];
  for (const [key, value] of Object.entries(safePayload)) {
    if (KNOWN_PREVIEW_KEYS.has(key)) {
      continue;
    }
    fallbackEntries.push({ key, value: formatFallbackValue(value) });
  }

  return {
    referenceNo: readFirstString(safePayload, ['reference_no']),
    contactName: readFirstString(safePayload, [
      'contact_name',
      'supplier_name',
      'vendor_name',
      'customer_name',
    ]),
    dueDate: readFirstString(safePayload, ['due_date']),
    recipient: readFirstString(safePayload, ['recipient', 'to']),
    channel: readFirstString(safePayload, ['channel']),
    message: readFirstString(safePayload, ['message']),
    messageHtml: readFirstString(safePayload, ['message_html']),
    emailSubject: readFirstString(safePayload, ['email_subject', 'subject']),
    emailBody: readFirstString(safePayload, ['email_body']),
    emailBodyHtml: readFirstString(safePayload, ['email_body_html']),
    items,
    fallbackEntries,
  };
}

export function resolveDraftRiskLevel(draft: ActionDraft): ApprovalRiskLevel {
  if (draft.risk_level !== undefined) {
    return draft.risk_level;
  }
  if (
    draft.duplicate_warning !== null ||
    draft.confidence_score < 60 ||
    (draft.total_amount !== null && draft.total_amount >= 10_000_000)
  ) {
    return 'high';
  }
  if (
    draft.confidence_score < 85 ||
    draft.action_type === 'record_purchase' ||
    draft.action_type === 'record_sale' ||
    draft.action_type === 'stock_adjustment' ||
    (draft.total_amount !== null && draft.total_amount >= 1_000_000)
  ) {
    return 'medium';
  }
  return 'low';
}
