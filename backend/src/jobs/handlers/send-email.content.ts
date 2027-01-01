import { z } from 'zod';
import { renderPersonalEmailHtml } from '../../lib/email-layout.js';
import { htmlToPlainText, isEmptyRichHtml, sanitizeEmailHtml } from '../../lib/email-rich-html.js';
import { extractDraftItems } from './execute-draft-actions.js';
import type { ContactEmailContext } from './send-email.dto.js';

const MAX_SUBJECT_LENGTH = 200;
const MAX_BODY_LENGTH = 10_000;

type EmailContentSource = Pick<
  ContactEmailContext,
  'action_type' | 'payload' | 'total_amount' | 'workspace_name' | 'owner_name' | 'contact_name'
>;

export function resolveContactSenderName(
  context: Pick<ContactEmailContext, 'owner_name' | 'workspace_name'>,
): string {
  const ownerName = context.owner_name?.trim() ?? '';
  if (ownerName !== '') {
    return ownerName;
  }
  const workspaceName = context.workspace_name.trim();
  return workspaceName !== '' ? workspaceName : 'Pengguna Artha';
}

const emailSchema = z.string().trim().pipe(z.email());

export function parseEmail(value: string | null): string | undefined {
  return emailSchema.safeParse(value).data;
}

export interface EmailContent {
  readonly subject: string;
  readonly text: string;
  readonly badge?: string | undefined;
  readonly cardTitle?: string | undefined;
}

function readText(record: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

function readNumber(record: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value);
}

function formatItemLines(payload: Record<string, unknown>): string[] {
  return extractDraftItems(payload).flatMap((item) => {
    const name = readText(item, 'name', 'product_name', 'sku');
    const qty = readNumber(item, 'qty', 'quantity');
    if (name === null || qty === null) return [];
    const unit = readText(item, 'unit');
    const price = readNumber(item, 'unit_price', 'price');
    return [
      `- ${name}: ${formatNumber(qty)}${unit === null ? '' : ` ${unit}`}${price === null ? '' : ` x Rp${formatNumber(price)}`}`,
    ];
  });
}

function buildTemplate(context: EmailContentSource): EmailContent | null {
  const { payload, total_amount: total } = context;
  const sender = resolveContactSenderName(context);
  const greeting = `Halo ${context.contact_name ?? 'Bapak/Ibu'},`;
  const closing = `Terima kasih,\n${sender}`;
  const message = readText(payload, 'message');

  if (context.action_type === 'followup_message') {
    return message === null
      ? null
      : {
          subject: `Pesan dari ${sender}`,
          badge: 'Pesan',
          cardTitle: `Dari ${sender}`,
          text: message,
        };
  }

  const isOrder = context.action_type === 'purchase_order_draft';
  const items = formatItemLines(payload);
  if (items.length !== extractDraftItems(payload).length || (items.length === 0 && (isOrder || total === null))) {
    return null;
  }

  const reference = readText(payload, 'reference_no');
  const dueDate = readText(payload, 'due_date');
  const details = [
    ...items,
    ...(total === null ? [] : [`Total: Rp${formatNumber(total)}`]),
    ...(dueDate === null ? [] : [`Jatuh tempo: ${dueDate}`]),
  ].join('\n');
  const suffix = `${reference === null ? '' : ` ${reference}`} dari ${sender}`;
  const cardTitle = reference !== null ? `${reference} dari ${sender}` : `Dari ${sender}`;

  return isOrder
    ? {
        subject: `Pesanan barang${suffix}`,
        badge: 'Pesanan',
        cardTitle,
        text: `${greeting}\n\nKami ingin memesan barang berikut:\n\n${details}\n\nMohon konfirmasi ketersediaan barang dan jadwal pengirimannya.\n\n${closing}`,
      }
    : {
        subject: `Tagihan${suffix}`,
        badge: 'Tagihan',
        cardTitle,
        text: `${greeting}\n\nBerikut rincian tagihan Anda:\n\n${details}\n\nMohon konfirmasi setelah pembayaran dilakukan.\n\n${closing}`,
      };
}

export function buildContactEmail(
  context: EmailContentSource,
): (EmailContent & { readonly html: string }) | null {
  const customText = readText(context.payload, 'email_body');
  const rawRichHtml =
    customText !== null || readText(context.payload, 'email_body_html') !== null
      ? readText(context.payload, 'email_body_html')
      : context.action_type === 'followup_message'
        ? readText(context.payload, 'message_html')
        : null;
  const sanitizedRich = rawRichHtml !== null ? sanitizeEmailHtml(rawRichHtml) : '';
  const richHtml = sanitizedRich !== '' && !isEmptyRichHtml(sanitizedRich) ? sanitizedRich : undefined;

  const template = buildTemplate(context);
  const text = (
    customText ??
    template?.text ??
    (richHtml !== undefined ? htmlToPlainText(richHtml) : undefined)
  )?.slice(0, MAX_BODY_LENGTH);
  if (text === undefined) return null;

  const sender = resolveContactSenderName(context);
  const customSubject = readText(context.payload, 'email_subject', 'subject');
  const subject = (
    customSubject ??
    template?.subject ??
    `Pesan dari ${sender}`
  )
    .replace(/\s+/g, ' ')
    .slice(0, MAX_SUBJECT_LENGTH);
  const cardTitle = (customSubject ?? template?.cardTitle ?? `Dari ${sender}`)
    .replace(/\s+/g, ' ')
    .slice(0, MAX_SUBJECT_LENGTH);
  return {
    subject,
    text,
    html: renderPersonalEmailHtml({
      sender,
      badge: template?.badge ?? 'Pesan',
      title: cardTitle,
      text,
      richHtml,
    }),
  };
}
