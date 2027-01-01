import {
  sanitizeEmailHref,
  sanitizeEmailHtml,
  styleEmailRichHtml,
} from './email-rich-html.js';

export interface EmailDetailRow {
  readonly label: string;
  readonly value: string;
  readonly href?: string | undefined;
  readonly tone?: 'default' | 'accent' | 'success' | 'danger' | undefined;
  readonly mono?: boolean | undefined;
}

export interface EmailAction {
  readonly label: string;
  readonly href: string;
}

export interface EmailHighlight {
  readonly label: string;
  readonly value: string;
}

export interface EmailLayout {
  readonly sender: string;
  readonly badge?: string | undefined;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly details?: readonly EmailDetailRow[] | undefined;
  readonly detailBoxVariant?: 'blue' | 'neutral' | undefined;
  readonly highlight?: EmailHighlight | undefined;
  readonly text: string;
  readonly textHeading?: string | undefined;
  readonly richHtml?: string | undefined;
  readonly action?: EmailAction | undefined;
  readonly footerNote?: string | undefined;
  readonly maxWidth?: number | undefined;
}

export interface PersonalEmailLayout {
  readonly sender?: string | undefined;
  readonly badge?: string | undefined;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly text: string;
  readonly richHtml?: string | undefined;
  readonly footerNote?: string | undefined;
}

const ARTHA_LOGO_URL =
  'https://mptklzwbekayskonfnpx.supabase.co/storage/v1/object/public/brand-assets/artha-logo.png';
const FONT =
  "font-family:'Google Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const MONO_FONT =
  "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono','Courier New',monospace";

const DARK_STYLE = `<style>
@media (prefers-color-scheme: dark) {
  .artha-bg { background-color: #000000 !important; }
  .artha-card { background-color: #0a0a0a !important; border-color: #262626 !important; }
  .artha-title, .artha-brand-text, .artha-val { color: #fafafa !important; }
  .artha-copy, .artha-muted, .artha-label { color: #a3a3a3 !important; }
  .artha-badge { background-color: #0b1f3a !important; border-color: #1d4d88 !important; color: #7eb7f7 !important; }
  .artha-box-blue { background-color: #0b1f3a !important; border-color: #1d4d88 !important; }
  .artha-box-neutral { background-color: #141414 !important; border-color: #262626 !important; }
  .artha-row-border { border-bottom-color: #1e293b !important; }
  .artha-highlight-label { color: #7eb7f7 !important; }
  .artha-highlight-val { color: #d6e9ff !important; }
  .artha-link { color: #5ca3f3 !important; }
  .artha-divider { border-top-color: #262626 !important; }
  .artha-footer-text { color: #737373 !important; }
}
</style>`;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function resolveValueColor(tone: EmailDetailRow['tone']): string {
  switch (tone) {
    case 'accent':
      return '#114488';
    case 'success':
      return '#15803d';
    case 'danger':
      return '#b91c1c';
    default:
      return '#0f172a';
  }
}

function renderDetailRow(row: EmailDetailRow, isLast: boolean, isBlueBox: boolean): string {
  const borderColor = isBlueBox ? '#dbeafe' : '#e2e8f0';
  const borderStyle = isLast ? '' : `border-bottom:1px solid ${borderColor};`;
  const valueFont = row.mono === true ? `${MONO_FONT};font-weight:700;` : 'font-weight:600;';
  const safeHref = row.href !== undefined ? sanitizeEmailHref(row.href) : null;
  const valueContent =
    safeHref !== null
      ? `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" class="artha-link" style="color:#115ab2;text-decoration:underline;font-weight:600;">${escapeHtml(row.value)}</a>`
      : escapeHtml(row.value);

  return `<tr>
    <td class="artha-label ${isLast ? '' : 'artha-row-border'}" style="padding:7px 0;${borderStyle}font-size:12.5px;line-height:1.5;color:#475569;vertical-align:top;">${escapeHtml(row.label)}</td>
    <td align="right" class="artha-val ${isLast ? '' : 'artha-row-border'}" style="padding:7px 0 7px 14px;${borderStyle}font-size:13px;line-height:1.5;color:${resolveValueColor(row.tone)};${valueFont}vertical-align:top;">${valueContent}</td>
  </tr>`;
}

function renderDetailTable(
  rows: readonly EmailDetailRow[],
  variant: 'blue' | 'neutral',
): string {
  if (rows.length === 0) return '';
  const isBlue = variant === 'blue';
  const bg = isBlue ? '#eff6ff' : '#f8fafc';
  const border = isBlue ? '#bfdbfe' : '#e2e8f0';
  const cls = isBlue ? 'artha-box-blue' : 'artha-box-neutral';
  const renderedRows = rows
    .map((row, idx) => renderDetailRow(row, idx === rows.length - 1, isBlue))
    .join('');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="${cls}" style="background-color:${bg};border:1px solid ${border};border-radius:12px;margin-bottom:16px;">
    <tr>
      <td style="padding:12px 18px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
          ${renderedRows}
        </table>
      </td>
    </tr>
  </table>`;
}

function renderHighlightBox(highlight: EmailHighlight): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="artha-box-blue" style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;margin-bottom:18px;">
    <tr>
      <td class="artha-highlight-label" style="padding:14px 18px;font-size:11.5px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#1d4ed8;">${escapeHtml(highlight.label)}</td>
      <td align="right" class="artha-highlight-val" style="padding:14px 18px;font-size:20px;font-weight:700;color:#114488;white-space:nowrap;">${escapeHtml(highlight.value)}</td>
    </tr>
  </table>`;
}

function renderTextParagraphs(text: string): string {
  return text
    .replaceAll('\r\n', '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block !== '')
    .map((block) => {
      const lines = block.split('\n').map((line) => escapeHtml(line.trim())).join('<br />');
      return `<p class="artha-copy" style="margin:0 0 10px;${FONT};font-size:13.5px;line-height:1.65;color:#334155;">${lines}</p>`;
    })
    .join('');
}

function renderContentBox(
  heading: string | undefined,
  bodyHtml: string,
): string {
  if (bodyHtml.trim() === '') return '';
  const headingHtml =
    heading !== undefined && heading.trim() !== ''
      ? `<div class="artha-label" style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;margin-bottom:8px;">${escapeHtml(heading)}</div>`
      : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="artha-box-neutral" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:18px;">
    <tr>
      <td style="padding:14px 18px;text-align:left;">
        ${headingHtml}
        ${bodyHtml}
      </td>
    </tr>
  </table>`;
}

function renderActionSection(action: EmailAction): string {
  const safeHref = sanitizeEmailHref(action.href);
  if (safeHref === null) return '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td align="center" class="artha-divider" style="border-top:1px solid #e2e8f0;padding-top:18px;">
        <a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#115ab2;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;padding:10px 22px;border-radius:8px;">${escapeHtml(action.label)}</a>
      </td>
    </tr>
  </table>`;
}

function renderCardShell({
  maxWidth,
  badge,
  title,
  subtitle,
  bodyHtml,
  footerHtml,
}: {
  readonly maxWidth: number;
  readonly badge?: string | undefined;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly bodyHtml: string;
  readonly footerHtml: string;
}): string {
  const badgeHtml =
    badge !== undefined && badge.trim() !== ''
      ? `<tr>
          <td align="center" style="padding-bottom:12px;">
            <span class="artha-badge" style="display:inline-block;padding:5px 14px;background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#1d4ed8;line-height:1.2;">${escapeHtml(badge)}</span>
          </td>
        </tr>`
      : '';

  const subtitleHtml =
    subtitle !== undefined && subtitle.trim() !== ''
      ? `<tr>
          <td align="center" class="artha-copy" style="padding-bottom:20px;font-size:14px;line-height:1.6;color:#475569;">${escapeHtml(subtitle)}</td>
        </tr>`
      : '';

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<title>${escapeHtml(title)}</title>
${DARK_STYLE}
</head>
<body class="artha-bg" style="margin:0;padding:0;background-color:#f4f7fb;${FONT};color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="artha-bg" style="background-color:#f4f7fb;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="artha-card" style="max-width:${maxWidth}px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td height="4" style="height:4px;background-color:#115ab2;background-image:linear-gradient(90deg,#115ab2 0%,#2563eb 55%,#38bdf8 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="padding-bottom:20px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle" style="line-height:0;">
                          <img src="${ARTHA_LOGO_URL}" alt="Artha" width="36" height="36" style="display:block;width:36px;height:36px;border:0;outline:none;text-decoration:none;" />
                        </td>
                        <td class="artha-brand-text" valign="middle" style="padding-left:10px;font-size:22px;font-weight:700;letter-spacing:-0.025em;color:#0f172a;line-height:1;">
                          Artha
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                ${badgeHtml}
                <tr>
                  <td align="center" class="artha-title" style="padding-bottom:${subtitleHtml !== '' ? '8px' : '20px'};font-size:21px;font-weight:700;letter-spacing:-0.02em;line-height:1.35;color:#0f172a;">
                    ${escapeHtml(title)}
                  </td>
                </tr>
                ${subtitleHtml}
                <tr>
                  <td>${bodyHtml}</td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:${maxWidth}px;">
          <tr>
            <td align="center" class="artha-footer-text" style="padding:16px 16px 0 16px;font-size:12px;line-height:1.5;color:#64748b;">
              ${footerHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderEmailHtml({
  sender,
  badge,
  title,
  subtitle,
  details,
  detailBoxVariant = 'blue',
  highlight,
  text,
  textHeading,
  richHtml,
  action,
  footerNote,
  maxWidth = 540,
}: EmailLayout): string {
  const safeRich = richHtml !== undefined ? sanitizeEmailHtml(richHtml) : '';
  const mainBody =
    safeRich !== ''
      ? styleEmailRichHtml(safeRich)
      : renderTextParagraphs(text);

  const sections = [
    details !== undefined && details.length > 0
      ? renderDetailTable(details, detailBoxVariant)
      : '',
    highlight !== undefined ? renderHighlightBox(highlight) : '',
    renderContentBox(textHeading, mainBody),
    action !== undefined ? renderActionSection(action) : '',
  ].join('');

  const defaultFooter =
    sender === 'Artha'
      ? 'Notifikasi otomatis dari Artha.'
      : `Dikirim oleh <strong>${escapeHtml(sender)}</strong> melalui Artha.`;
  const footerHtml =
    footerNote !== undefined && footerNote.trim() !== ''
      ? `${defaultFooter} ${escapeHtml(footerNote)}`
      : defaultFooter;

  return renderCardShell({
    maxWidth,
    badge,
    title,
    subtitle,
    bodyHtml: sections,
    footerHtml,
  });
}

function parsePersonalStructuredBlocks(text: string): {
  readonly details: EmailDetailRow[];
  readonly highlight: EmailHighlight | undefined;
  readonly intro: string | undefined;
  readonly closing: string[];
} {
  const blocks = text
    .replaceAll('\r\n', '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block !== '');

  const details: EmailDetailRow[] = [];
  let highlight: EmailHighlight | undefined;
  const introBlocks: string[] = [];
  const closing: string[] = [];
  let seenStructured = false;

  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trim()).filter((line) => line !== '');
    const isStructured = lines.some(
      (line) =>
        /^Total: (.+)$/.test(line) ||
        /^Jatuh tempo: (.+)$/.test(line) ||
        /^- (.+?)(?:: (.+))?$/.test(line),
    );
    if (!isStructured) {
      if (seenStructured) {
        closing.push(block);
      } else {
        introBlocks.push(block);
      }
      continue;
    }
    seenStructured = true;

    for (const line of lines) {
      const total = /^Total: (.+)$/.exec(line)?.[1];
      if (total !== undefined) {
        highlight = { label: 'Total', value: total };
        continue;
      }
      const dueDate = /^Jatuh tempo: (.+)$/.exec(line)?.[1];
      if (dueDate !== undefined) {
        details.push({ label: 'Jatuh tempo', value: dueDate });
        continue;
      }
      const item = /^- (.+?)(?:: (.+))?$/.exec(line);
      if (item !== null) {
        details.push({ label: item[1] ?? '', value: item[2] ?? '' });
      }
    }
  }

  const intro =
    introBlocks.length > 0 && seenStructured ? introBlocks.join(' ') : undefined;
  const finalClosing = seenStructured ? closing : introBlocks;

  return { details, highlight, intro, closing: finalClosing };
}

export function renderPersonalEmailHtml({
  sender = 'Artha',
  badge,
  title,
  subtitle,
  text,
  richHtml,
  footerNote,
}: PersonalEmailLayout): string {
  const safeRich = richHtml !== undefined ? sanitizeEmailHtml(richHtml) : '';
  const footerHtml =
    sender === 'Artha'
      ? 'Notifikasi otomatis dari Artha.'
      : `Dikirim oleh <strong>${escapeHtml(sender)}</strong> melalui Artha.`;
  const fullFooter =
    footerNote !== undefined && footerNote.trim() !== ''
      ? `${footerHtml} ${escapeHtml(footerNote)}`
      : footerHtml;

  if (safeRich !== '') {
    return renderCardShell({
      maxWidth: 540,
      badge,
      title,
      subtitle,
      bodyHtml: renderContentBox(undefined, styleEmailRichHtml(safeRich)),
      footerHtml: fullFooter,
    });
  }

  const parsed = parsePersonalStructuredBlocks(text);
  const resolvedSubtitle =
    subtitle !== undefined && subtitle.trim() !== ''
      ? subtitle
      : parsed.intro?.replace(/\n+/g, ' ');

  const closingHtml =
    parsed.closing.length > 0
      ? `<div class="artha-copy" style="font-size:13.5px;line-height:1.65;color:#475569;text-align:center;">${parsed.closing
          .map((block) =>
            block
              .split('\n')
              .map((line) => escapeHtml(line.trim()))
              .join('<br />'),
          )
          .join('<br /><br />')}</div>`
      : '';

  const bodyHtml =
    parsed.details.length > 0 || parsed.highlight !== undefined
      ? [
          renderDetailTable(parsed.details, 'neutral'),
          parsed.highlight !== undefined ? renderHighlightBox(parsed.highlight) : '',
          closingHtml,
        ].join('')
      : renderContentBox(undefined, renderTextParagraphs(text));

  return renderCardShell({
    maxWidth: 540,
    badge,
    title,
    subtitle: resolvedSubtitle,
    bodyHtml,
    footerHtml: fullFooter,
  });
}
