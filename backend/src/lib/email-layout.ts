export type EmailArt = 'message' | 'order' | 'invoice';

export interface EmailLayout {
  readonly sender: string;
  readonly title: string;
  readonly text: string;
  readonly art: EmailArt;
}

const ART: Record<EmailArt, string> = {
  message: String.raw`
 _______________
|\             /|
|  \         /  |
|    \  _  /    |
|    /     \    |
|__/_________\__|`,
  order: String.raw`
     __________
    /   /  /  /|
   /___/__/__/ |
  |   |__|   | |
  |          | |
  |  [====]  | /
  |__________|/ `,
  invoice: String.raw`
 ______________
|              |
|  ==========  |
|  =======     |
|  ----------  |
|  Rp  ######  |
|/\/\/\/\/\/\/\|`,
};

const FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const BLUE = '#1054ad';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderRow(symbol: string, label: string, value: string): string {
  return `<tr><td style="padding:12px 0;border-bottom:1px dashed #b9c7dc;${FONT};font-size:15px;line-height:22px;color:#142033"><span style="color:${BLUE}">${symbol}</span>&nbsp; ${escapeHtml(label)}</td><td align="right" style="padding:12px 0 12px 12px;border-bottom:1px dashed #b9c7dc;${FONT};font-size:15px;line-height:22px;font-weight:700;color:#142033">${escapeHtml(value)}</td></tr>`;
}

function renderLine(line: string): string {
  const total = /^Total: (.+)$/.exec(line)?.[1];
  if (total !== undefined) {
    return `<tr><td style="padding:16px;background:${BLUE};${FONT};font-size:14px;font-weight:700;letter-spacing:2px;color:#ffffff">&#9670; TOTAL</td><td align="right" style="padding:16px;background:${BLUE};${FONT};font-size:22px;font-weight:800;color:#ffffff">${escapeHtml(total)}</td></tr>`;
  }
  const dueDate = /^Jatuh tempo: (.+)$/.exec(line)?.[1];
  if (dueDate !== undefined) return renderRow('&#9656;', 'Jatuh tempo', dueDate);
  const item = /^- (.+?)(?:: (.+))?$/.exec(line);
  if (item !== null) return renderRow('&#9670;', item[1] ?? '', item[2] ?? '');
  return `<tr><td colspan="2" style="${FONT};font-size:16px;line-height:26px;color:#2b3a52">${escapeHtml(line)}</td></tr>`;
}

function renderBlock(block: string): string {
  const rows = block.split('\n').map((line) => renderLine(line.trim())).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px">${rows}</table>`;
}

export function renderEmailHtml({ sender, title, text, art }: EmailLayout): string {
  const blocks = text
    .replaceAll('\r\n', '\n')
    .split(/\n\s*\n/)
    .filter((block) => block.trim() !== '')
    .map((block) => renderBlock(block.trim()))
    .join('');
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#e9eff8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e9eff8"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:2px solid ${BLUE}">
<tr><td align="center" style="padding:24px 20px;background:${BLUE};${FONT};color:#ffffff"><div aria-hidden="true" style="font-size:12px;letter-spacing:6px;color:#c9dcf7">&#9670; &#9671; &#9670; &#9671; &#9670;</div><div style="padding-top:8px;font-size:22px;line-height:30px;font-weight:800">${escapeHtml(sender)}</div></td></tr>
<tr><td align="center" style="padding:32px 20px 0"><pre aria-hidden="true" style="display:inline-block;margin:0;text-align:left;font-family:'Courier New',Courier,monospace;font-size:16px;line-height:18px;font-weight:700;color:${BLUE}">${ART[art].slice(1)}</pre></td></tr>
<tr><td align="center" style="padding:24px 24px 0;${FONT};font-size:28px;line-height:36px;font-weight:800;color:#0d1a2e">${escapeHtml(title)}</td></tr>
<tr><td aria-hidden="true" align="center" style="padding:16px 24px 24px;font-size:16px;line-height:20px;color:${BLUE}">&#9473;&#9473;&#9473;&#9473; &#10022; &#9473;&#9473;&#9473;&#9473;</td></tr>
<tr><td style="padding:0 28px 12px">${blocks}</td></tr>
<tr><td align="center" style="padding:20px 24px;border-top:2px dashed ${BLUE};${FONT};font-size:13px;line-height:20px;color:#4a5a73">${sender === 'Artha' ? 'Pemberitahuan otomatis dari Artha' : `Dikirim oleh <strong>${escapeHtml(sender)}</strong> melalui Artha`}</td></tr>
</table></td></tr></table></body></html>`;
}
