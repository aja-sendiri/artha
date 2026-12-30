const FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MAX_RICH_HTML_LENGTH = 30_000;

const TAG_NORMALIZATION: Readonly<Record<string, string>> = {
  p: 'p',
  br: 'br',
  strong: 'strong',
  b: 'strong',
  em: 'em',
  i: 'em',
  u: 'u',
  ul: 'ul',
  ol: 'ol',
  li: 'li',
  a: 'a',
};

const VOID_TAGS = new Set(['br']);
const BLOCK_CONTENT_DROP = new Set(['script', 'style', 'iframe', 'object', 'svg', 'math']);

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, raw: string) => {
    const lower = raw.toLowerCase();
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return NAMED_ENTITIES[lower] ?? match;
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function stripControlChars(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += value[i];
    }
  }
  return out;
}

export function sanitizeEmailHref(rawHref: string): string | null {
  const decoded = stripControlChars(decodeEntities(rawHref)).trim();
  if (decoded === '') {
    return null;
  }
  const lower = decoded.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:')
  ) {
    return decoded;
  }
  return null;
}

function extractHrefAttribute(rawAttrs: string): string | null {
  const doubleQuoted = /(?:^|\s)href\s*=\s*"([^"]*)"/i.exec(rawAttrs);
  if (doubleQuoted?.[1] !== undefined) {
    return sanitizeEmailHref(doubleQuoted[1]);
  }
  const singleQuoted = /(?:^|\s)href\s*=\s*'([^']*)'/i.exec(rawAttrs);
  if (singleQuoted?.[1] !== undefined) {
    return sanitizeEmailHref(singleQuoted[1]);
  }
  const unquoted = /(?:^|\s)href\s*=\s*([^\s"'=<>`]+)/i.exec(rawAttrs);
  if (unquoted?.[1] !== undefined) {
    return sanitizeEmailHref(unquoted[1]);
  }
  return null;
}

export function sanitizeEmailHtml(raw: string): string {
  const input = raw.slice(0, MAX_RICH_HTML_LENGTH).replace(/<!--[\s\S]*?-->/g, '');
  const tokenPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

  const out: string[] = [];
  const openStack: string[] = [];
  let droppingTag: string | null = null;
  let lastIndex = 0;

  let match: RegExpExecArray | null = tokenPattern.exec(input);
  while (match !== null) {
    if (droppingTag === null && match.index > lastIndex) {
      const textChunk = input.slice(lastIndex, match.index);
      out.push(escapeHtml(decodeEntities(textChunk)));
    }
    lastIndex = tokenPattern.lastIndex;

    const isClosing = match[1] === '/';
    const rawTag = (match[2] ?? '').toLowerCase();
    const rawAttrs = match[3] ?? '';

    if (droppingTag !== null) {
      if (isClosing && rawTag === droppingTag) {
        droppingTag = null;
      }
      match = tokenPattern.exec(input);
      continue;
    }

    if (!isClosing && BLOCK_CONTENT_DROP.has(rawTag)) {
      const isSelfClosing = rawAttrs.trimEnd().endsWith('/');
      if (!isSelfClosing) {
        droppingTag = rawTag;
      }
      match = tokenPattern.exec(input);
      continue;
    }

    const normalized = TAG_NORMALIZATION[rawTag];
    if (normalized === undefined) {
      match = tokenPattern.exec(input);
      continue;
    }

    if (VOID_TAGS.has(normalized)) {
      if (!isClosing) {
        out.push(`<${normalized}>`);
      }
      match = tokenPattern.exec(input);
      continue;
    }

    if (isClosing) {
      const stackIdx = openStack.lastIndexOf(normalized);
      if (stackIdx !== -1) {
        while (openStack.length > stackIdx) {
          const popped = openStack.pop();
          if (popped !== undefined) {
            out.push(`</${popped}>`);
          }
        }
      }
      match = tokenPattern.exec(input);
      continue;
    }

    if (normalized === 'a') {
      const href = extractHrefAttribute(rawAttrs);
      if (href === null) {
        match = tokenPattern.exec(input);
        continue;
      }
      out.push(`<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`);
      openStack.push('a');
    } else {
      out.push(`<${normalized}>`);
      openStack.push(normalized);
    }

    match = tokenPattern.exec(input);
  }

  if (droppingTag === null && lastIndex < input.length) {
    const trailing = input.slice(lastIndex).replaceAll('<', '');
    out.push(escapeHtml(decodeEntities(trailing)));
  }

  while (openStack.length > 0) {
    const popped = openStack.pop();
    if (popped !== undefined) {
      out.push(`</${popped}>`);
    }
  }

  return out.join('').trim();
}

export function htmlToPlainText(safeHtml: string): string {
  const withBreaks = safeHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/(?:p|li|ul|ol)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(withBreaks)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isEmptyRichHtml(safeHtml: string): boolean {
  return htmlToPlainText(safeHtml) === '';
}

export function styleEmailRichHtml(safeHtml: string): string {
  return safeHtml
    .replaceAll(
      '<p>',
      `<p class="artha-copy" style="margin:0 0 12px;${FONT};font-size:14px;line-height:1.6;color:#475569">`,
    )
    .replaceAll(
      '<ul>',
      `<ul class="artha-copy" style="margin:0 0 12px;padding-left:22px;${FONT};font-size:14px;line-height:1.6;color:#475569;text-align:left">`,
    )
    .replaceAll(
      '<ol>',
      `<ol class="artha-copy" style="margin:0 0 12px;padding-left:22px;${FONT};font-size:14px;line-height:1.6;color:#475569;text-align:left">`,
    )
    .replaceAll('<li>', '<li style="margin:0 0 4px">')
    .replaceAll(
      '<a href="',
      '<a class="artha-link" style="color:#115ab2;text-decoration:underline" href="',
    );
}

export function stylePersonalEmailRichHtml(safeHtml: string): string {
  return safeHtml
    .replaceAll('<p>', '<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#202124">')
    .replaceAll(
      '<ul>',
      '<ul style="margin:0 0 12px;padding-left:22px;font-size:14px;line-height:1.6;color:#202124">',
    )
    .replaceAll(
      '<ol>',
      '<ol style="margin:0 0 12px;padding-left:22px;font-size:14px;line-height:1.6;color:#202124">',
    )
    .replaceAll('<li>', '<li style="margin:0 0 4px">')
    .replaceAll('<a href="', '<a style="color:#1155cc;text-decoration:underline" href="');
}
