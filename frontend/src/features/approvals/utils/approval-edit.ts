import {
  isManualOnlyExternalActionType,
  type ActionDraft,
} from '@/features/approvals/types/schema';
import { payloadItemSchema } from '@/features/approvals/utils/approval-formatters';

export function canEditApprovalDraft(draft: ActionDraft | null): boolean {
  return (
    draft !== null &&
    draft.status === 'pending_review' &&
    !isManualOnlyExternalActionType(draft.action_type)
  );
}

export interface ApprovalEditItem {
  readonly index: number;
  readonly label: string;
  readonly canRename: boolean;
  readonly name: string;
  readonly unit: string | null;
  readonly qty: string;
  readonly unitPrice: string;
  readonly reason: string;
}

export interface ApprovalEditForm {
  readonly title: string;
  readonly summary: string;
  readonly total: string;
  readonly referenceNo: string;
  readonly dueDate: string;
  readonly message: string;
  readonly messageHtml: string;
  readonly emailSubject: string;
  readonly emailBody: string;
  readonly emailBodyHtml: string;
  readonly items: readonly ApprovalEditItem[];
  readonly removedItems: readonly number[];
}

export interface ApprovalEditBody {
  readonly expected_updated_at: string;
  readonly title: string;
  readonly summary: string;
  readonly total_amount?: number | null;
  readonly reference_no?: string;
  readonly due_date?: string;
  readonly message?: string;
  readonly message_html?: string;
  readonly email_subject?: string;
  readonly email_body?: string;
  readonly email_body_html?: string;
  readonly items?: ReadonlyArray<{
    readonly index: number;
    readonly name?: string;
    readonly qty: number;
    readonly unit_price?: number | null;
    readonly reason?: string;
  }>;
  readonly removed_items?: readonly number[];
}

export function getApprovalEditFields(draft: ActionDraft) {
  const isStock = draft.action_type === 'stock_adjustment';
  const isMessage = draft.action_type === 'followup_message';
  const channel = draft.payload?.channel;
  const sendsEmail =
    draft.action_type === 'purchase_order_draft' ||
    draft.action_type === 'invoice_draft' ||
    (isMessage &&
      (typeof channel !== 'string' || ['', 'email'].includes(channel.trim().toLowerCase())));
  const hasStoredEmailSubject =
    typeof draft.payload?.email_subject === 'string' ||
    typeof draft.payload?.subject === 'string';
  return {
    isStock,
    isMessage,
    hasTotal: !isStock && !isMessage,
    hasStoredEmailSubject,
    hasEmailSubject: sendsEmail || hasStoredEmailSubject,
    hasEmailBody: typeof draft.payload?.email_body === 'string',
  };
}

function toText(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

export function toApprovalEditForm(draft: ActionDraft): ApprovalEditForm {
  const payload = draft.payload ?? {};
  const { isStock } = getApprovalEditFields(draft);
  const rawItems: readonly unknown[] = Array.isArray(payload.items) ? payload.items : [];

  return {
    title: draft.title,
    summary: draft.summary ?? '',
    total: toText(draft.total_amount),
    referenceNo: toText(payload.reference_no),
    dueDate: toText(payload.due_date),
    message: toText(payload.message),
    messageHtml: toText(payload.message_html),
    emailSubject: toText(payload.email_subject ?? payload.subject),
    emailBody: toText(payload.email_body),
    emailBodyHtml: toText(payload.email_body_html),
    items: rawItems.flatMap((raw, index) => {
      const parsed = payloadItemSchema.safeParse(raw);
      if (!parsed.success) {
        return [];
      }
      const item = parsed.data;
      const name = item.name ?? item.product_name ?? item.sku ?? '';
      const quantity = item.qty ?? item.quantity;
      return [
        {
          index,
          label: name !== '' ? name : `Item ${index + 1}`,
          canRename: item.product_id === undefined || item.product_id === null,
          name,
          unit: item.unit ?? null,
          qty: toText(isStock ? (item.delta_qty ?? quantity) : quantity),
          unitPrice: toText(item.unit_price ?? item.price),
          reason: item.reason ?? '',
        },
      ];
    }),
    removedItems: [],
  };
}

function sumItems(items: readonly ApprovalEditItem[]): number {
  return items.reduce((sum, item) => sum + Number(item.qty) * Number(item.unitPrice), 0);
}

function withItems(
  form: ApprovalEditForm,
  items: readonly ApprovalEditItem[],
): ApprovalEditForm {
  const total =
    form.total === ''
      ? ''
      : String(
          Math.max(
            0,
            Math.round((Number(form.total) + sumItems(items) - sumItems(form.items)) * 100) / 100,
          ),
        );
  return { ...form, items, total };
}

export function updateApprovalEditItem(
  form: ApprovalEditForm,
  index: number,
  patch: Partial<Pick<ApprovalEditItem, 'name' | 'qty' | 'unitPrice' | 'reason'>>,
): ApprovalEditForm {
  return withItems(
    form,
    form.items.map((item) => (item.index === index ? { ...item, ...patch } : item)),
  );
}

export function removeApprovalEditItem(form: ApprovalEditForm, index: number): ApprovalEditForm {
  return {
    ...withItems(
      form,
      form.items.filter((item) => item.index !== index),
    ),
    removedItems: [...form.removedItems, index],
  };
}

export function buildApprovalEditBody(
  draft: ActionDraft,
  form: ApprovalEditForm,
): ApprovalEditBody {
  const fields = getApprovalEditFields(draft);
  return {
    expected_updated_at: draft.updated_at,
    title: form.title,
    summary: form.summary,
    ...(fields.hasTotal
      ? {
          total_amount: form.total === '' ? null : Number(form.total),
          reference_no: form.referenceNo,
          due_date: form.dueDate,
        }
      : {}),
    ...(fields.isMessage ? { message: form.message, message_html: form.messageHtml } : {}),
    ...(fields.hasEmailSubject &&
    (fields.hasStoredEmailSubject || form.emailSubject.trim() !== '')
      ? { email_subject: form.emailSubject }
      : {}),
    ...(fields.hasEmailBody
      ? { email_body: form.emailBody, email_body_html: form.emailBodyHtml }
      : {}),
    ...(form.items.length > 0
      ? {
          items: form.items.map((item) => ({
            index: item.index,
            ...(item.canRename && item.name.trim() !== '' ? { name: item.name } : {}),
            qty: Number(item.qty),
            ...(fields.isStock
              ? { reason: item.reason }
              : { unit_price: item.unitPrice === '' ? null : Number(item.unitPrice) }),
          })),
        }
      : {}),
    ...(form.removedItems.length > 0 ? { removed_items: form.removedItems } : {}),
  };
}
