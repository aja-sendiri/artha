import { createElement, Fragment, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const TAG_MAP: Readonly<Record<string, string>> = {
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
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'svg', 'math']);

interface AstNode {
  readonly tag: string;
  readonly href?: string;
  readonly children: Array<AstNode | string>;
}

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
    return Object.hasOwn(NAMED_ENTITIES, lower) ? (NAMED_ENTITIES[lower] ?? match) : match;
  });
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

function extractSafeHref(rawAttrs: string): string | null {
  const doubleQuoted = /(?:^|\s)href\s*=\s*"([^"]*)"/i.exec(rawAttrs);
  const singleQuoted = /(?:^|\s)href\s*=\s*'([^']*)'/i.exec(rawAttrs);
  const unquoted = /(?:^|\s)href\s*=\s*([^\s"'=<>`]+)/i.exec(rawAttrs);
  const raw = doubleQuoted?.[1] ?? singleQuoted?.[1] ?? unquoted?.[1] ?? '';
  const cleaned = stripControlChars(decodeEntities(raw)).trim();
  const lower = cleaned.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:')
  ) {
    return cleaned;
  }
  return null;
}

function parseSafeHtmlToAst(html: string): Array<AstNode | string> {
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '');
  const tokenPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  const root: AstNode = { tag: 'root', children: [] };
  const stack: AstNode[] = [root];
  let droppingTag: string | null = null;
  let lastIndex = 0;

  let match: RegExpExecArray | null = tokenPattern.exec(cleaned);
  while (match !== null) {
    if (droppingTag === null && match.index > lastIndex) {
      stack[stack.length - 1]!.children.push(decodeEntities(cleaned.slice(lastIndex, match.index)));
    }
    lastIndex = tokenPattern.lastIndex;

    const isClosing = match[1] === '/';
    const rawTag = (match[2] ?? '').toLowerCase();
    const rawAttrs = match[3] ?? '';

    if (droppingTag !== null) {
      if (isClosing && rawTag === droppingTag) {
        droppingTag = null;
      }
      match = tokenPattern.exec(cleaned);
      continue;
    }

    if (!isClosing && DROP_WITH_CONTENT.has(rawTag)) {
      if (!rawAttrs.trimEnd().endsWith('/')) {
        droppingTag = rawTag;
      }
      match = tokenPattern.exec(cleaned);
      continue;
    }

    const mapped = Object.hasOwn(TAG_MAP, rawTag) ? TAG_MAP[rawTag] : undefined;
    if (mapped === undefined) {
      match = tokenPattern.exec(cleaned);
      continue;
    }

    if (VOID_TAGS.has(mapped)) {
      if (!isClosing) {
        stack[stack.length - 1]!.children.push({ tag: mapped, children: [] });
      }
      match = tokenPattern.exec(cleaned);
      continue;
    }

    if (isClosing) {
      for (let idx = stack.length - 1; idx >= 1; idx -= 1) {
        if (stack[idx]!.tag === mapped) {
          stack.length = idx;
          break;
        }
      }
      match = tokenPattern.exec(cleaned);
      continue;
    }

    if (mapped === 'a') {
      const href = extractSafeHref(rawAttrs);
      if (href === null) {
        match = tokenPattern.exec(cleaned);
        continue;
      }
      const node: AstNode = { tag: 'a', href, children: [] };
      stack[stack.length - 1]!.children.push(node);
      stack.push(node);
    } else {
      const node: AstNode = { tag: mapped, children: [] };
      stack[stack.length - 1]!.children.push(node);
      stack.push(node);
    }

    match = tokenPattern.exec(cleaned);
  }

  if (droppingTag === null && lastIndex < cleaned.length) {
    stack[stack.length - 1]!.children.push(decodeEntities(cleaned.slice(lastIndex)));
  }

  return root.children;
}

function renderNodes(nodes: ReadonlyArray<AstNode | string>, keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    if (typeof node === 'string') {
      return createElement(Fragment, { key }, node);
    }
    if (node.tag === 'br') {
      return createElement('br', { key });
    }
    if (node.tag === 'a') {
      return createElement(
        'a',
        {
          key,
          href: node.href,
          target: '_blank',
          rel: 'noopener noreferrer',
          className: 'text-primary underline underline-offset-2 hover:opacity-80',
        },
        ...renderNodes(node.children, key),
      );
    }
    return createElement(node.tag, { key }, ...renderNodes(node.children, key));
  });
}

export function SafeRichText({
  html,
  className,
}: {
  readonly html: string;
  readonly className?: string;
}) {
  const ast = parseSafeHtmlToAst(html);
  return (
    <div
      className={cn(
        'break-words text-sm leading-relaxed text-foreground',
        '[&_p]:mb-2 [&_p:last-child]:mb-0',
        '[&_ul]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul:last-child]:mb-0',
        '[&_ol]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol:last-child]:mb-0',
        '[&_li]:mb-0.5',
        '[&_strong]:font-semibold',
        className,
      )}
    >
      {renderNodes(ast, 'rt')}
    </div>
  );
}
