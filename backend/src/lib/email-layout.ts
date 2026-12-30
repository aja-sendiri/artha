import { sanitizeEmailHtml, styleEmailRichHtml, stylePersonalEmailRichHtml } from './email-rich-html.js';

export type EmailArt = 'message' | 'order' | 'invoice';

export interface EmailLayout {
  readonly sender: string;
  readonly title: string;
  readonly text: string;
  readonly richHtml?: string | undefined;
  readonly art?: EmailArt | undefined;
}

export interface PersonalEmailLayout {
  readonly title: string;
  readonly text: string;
  readonly richHtml?: string | undefined;
}

const ARTHA_LOGO_URL =
  'https://mptklzwbekayskonfnpx.supabase.co/storage/v1/object/public/brand-assets/artha-logo.png';

const PERSONAL_FONT =
  "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const SYSTEM_FONT =
  "font-family:'Google Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderPersonalDetailRow(label: string, value: string): string {
  return `<tr><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;line-height:1.45;color:#202124">${escapeHtml(label)}</td><td align="right" style="padding:8px 0 8px 16px;border-bottom:1px solid #e5e7eb;font-size:14px;line-height:1.45;color:#202124;white-space:nowrap">${escapeHtml(value)}</td></tr>`;
}

function renderPersonalBlock(block: string): string {
  const lines = block.split('\n').map((line) => line.trim()).filter((line) => line !== '');
  const isStructured = lines.some(
    (line) =>
      /^Total: (.+)$/.test(line) ||
      /^Jatuh tempo: (.+)$/.test(line) ||
      /^- (.+?)(?:: (.+))?$/.test(line),
  );
  if (!isStructured) {
    const joined = lines.map((line) => escapeHtml(line)).join('<br />');
    return `<p style="margin:0 0 12px;${PERSONAL_FONT};font-size:14px;line-height:1.6;color:#202124">${joined}</p>`;
  }

  const rows = lines
    .map((line) => {
      const total = /^Total: (.+)$/.exec(line)?.[1];
      if (total !== undefined) {
        return `<tr><td style="padding:10px 0 0;font-size:14px;font-weight:700;color:#202124">Total</td><td align="right" style="padding:10px 0 0 16px;font-size:15px;font-weight:700;color:#202124;white-space:nowrap">${escapeHtml(total)}</td></tr>`;
      }
      const dueDate = /^Jatuh tempo: (.+)$/.exec(line)?.[1];
      if (dueDate !== undefined) {
        return `<tr><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:13px;color:#5f6368">Jatuh tempo</td><td align="right" style="padding:8px 0 8px 16px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#202124;white-space:nowrap">${escapeHtml(dueDate)}</td></tr>`;
      }
      const item = /^- (.+?)(?:: (.+))?$/.exec(line);
      if (item !== null) {
        return renderPersonalDetailRow(item[1] ?? '', item[2] ?? '');
      }
      return `<tr><td colspan="2" style="padding:4px 0;font-size:14px;line-height:1.6;color:#202124">${escapeHtml(line)}</td></tr>`;
    })
    .join('');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;margin:0 0 16px;border-collapse:collapse">${rows}</table>`;
}

export function renderPersonalEmailHtml({
  title,
  text,
  richHtml,
}: PersonalEmailLayout): string {
  const safeRich = richHtml !== undefined ? sanitizeEmailHtml(richHtml) : '';
  const body =
    safeRich !== ''
      ? stylePersonalEmailRichHtml(safeRich)
      : text
          .replaceAll('\r\n', '\n')
          .split(/\n\s*\n/)
          .filter((block) => block.trim() !== '')
          .map((block) => renderPersonalBlock(block.trim()))
          .join('');

  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:12px 0;background-color:#ffffff;${PERSONAL_FONT};font-size:14px;line-height:1.6;color:#202124">
<div style="max-width:600px">${body}</div>
</body></html>`;
}

export function renderEmailHtml({ sender, title, text, richHtml }: EmailLayout): string {
  const safeRich = richHtml !== undefined ? sanitizeEmailHtml(richHtml) : '';
  const body =
    safeRich !== ''
      ? styleEmailRichHtml(safeRich)
      : text
          .replaceAll('\r\n', '\n')
          .split(/\n\s*\n/)
          .filter((block) => block.trim() !== '')
          .map(
            (block) =>
              `<p class="artha-copy" style="margin:0 0 12px;${SYSTEM_FONT};font-size:14px;line-height:1.6;color:#475569">${escapeHtml(block.trim()).replaceAll('\n', '<br />')}</p>`,
          )
          .join('');
  const footerText =
    sender === 'Artha'
      ? 'Notifikasi otomatis dari Artha.'
      : `Dikirim oleh <strong>${escapeHtml(sender)}</strong> melalui Artha.`;

  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeHtml(title)}</title>
<style>
@media (prefers-color-scheme: dark) {
  .artha-bg { background-color: #000000 !important; }
  .artha-card { background-color: #0a0a0a !important; border-color: #262626 !important; }
  .artha-title, .artha-brand-text { color: #fafafa !important; }
  .artha-copy { color: #a3a3a3 !important; }
  .artha-link { color: #5ca3f3 !important; }
  .artha-footer-text { color: #737373 !important; }
}
</style></head>
<body class="artha-bg" style="margin:0;padding:0;background-color:#f4f7fb;${SYSTEM_FONT};color:#0f172a;-webkit-font-smoothing:antialiased">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="artha-bg" style="background-color:#f4f7fb;padding:40px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="artha-card" style="max-width:480px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
<tr><td height="4" style="height:4px;background-color:#115ab2;background-image:linear-gradient(90deg,#115ab2 0%,#2563eb 55%,#38bdf8 100%);border-radius:15px 15px 0 0;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:32px 32px 28px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding-bottom:20px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="line-height:0"><img src="${ARTHA_LOGO_URL}" alt="Artha" width="36" height="36" style="display:block;width:36px;height:36px;border:0;outline:none;text-decoration:none" /></td><td class="artha-brand-text" valign="middle" style="padding-left:10px;font-size:22px;font-weight:700;letter-spacing:-0.025em;color:#0f172a;line-height:1">Artha</td></tr></table></td></tr>
<tr><td align="center" class="artha-title" style="padding-bottom:10px;font-size:20px;font-weight:700;letter-spacing:-0.02em;line-height:1.3;color:#0f172a">${escapeHtml(title)}</td></tr>
<tr><td align="center" class="artha-copy" style="font-size:14px;line-height:1.6;color:#475569">${body}</td></tr>
</table></td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px"><tr><td align="center" class="artha-footer-text" style="padding:16px 16px 0 16px;font-size:12px;line-height:1.5;color:#64748b">${footerText}</td></tr></table>
</td></tr></table></body></html>`;
}
