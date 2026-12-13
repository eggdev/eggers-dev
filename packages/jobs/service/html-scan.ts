import { decodeEntities } from '@repo/jobs/service/html-text';

/**
 * Linear O(N) HTML tag and attribute scanners. Attribute parsing isolates
 * quoted values (so `title="A hidden gem"` or `title="style='display:none'"`
 * never matches attribute names) and tag scanning bounds unclosed headers so
 * adversarial markup never causes quadratic scans.
 */

export type ScannedTag = {
  readonly closing: boolean;
  readonly selfClosing: boolean;
  readonly name: string;
  readonly attrs: string;
  readonly start: number;
  readonly end: number;
};

const isAsciiLetter = (code: number) =>
  (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a);

const isTagNameChar = (code: number) =>
  isAsciiLetter(code) || (code >= 0x30 && code <= 0x39) || code === 0x2d;

const isAttrNameChar = (code: number) =>
  isTagNameChar(code) || code === 0x2d || code === 0x5f || code === 0x3a;

const isSpace = (ch: string | undefined) =>
  ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f';

function skipSpaces(value: string, from: number): number {
  let pos = from;
  while (pos < value.length && isSpace(value[pos])) {
    pos++;
  }
  return pos;
}

function readAttrValue(
  attrs: string,
  from: number,
): { readonly hasValue: boolean; readonly value: string; readonly next: number } {
  let pos = skipSpaces(attrs, from);
  if (attrs[pos] !== '=') {
    return { hasValue: false, value: '', next: pos };
  }
  pos = skipSpaces(attrs, pos + 1);
  const quote = attrs[pos];
  if (quote === '"' || quote === "'") {
    const close = attrs.indexOf(quote, pos + 1);
    if (close === -1) {
      return { hasValue: true, value: attrs.slice(pos + 1), next: attrs.length };
    }
    return { hasValue: true, value: attrs.slice(pos + 1, close), next: close + 1 };
  }
  const start = pos;
  while (pos < attrs.length && !isSpace(attrs[pos]) && attrs[pos] !== '>') {
    pos++;
  }
  return { hasValue: true, value: attrs.slice(start, pos), next: pos };
}

/** Parses attribute names and values from an opening tag's attribute slice in O(M). */
export function parseAttributes(attrs: string): {
  readonly hidden: boolean;
  readonly style: string;
} {
  let hidden = false;
  const styles: Array<string> = [];
  let pos = 0;
  while (pos < attrs.length) {
    pos = skipSpaces(attrs, pos);
    const nameStart = pos;
    while (pos < attrs.length && isAttrNameChar(attrs.codePointAt(pos) ?? 0)) {
      pos++;
    }
    if (pos === nameStart) {
      pos++;
      continue;
    }
    const name = attrs.slice(nameStart, pos).toLowerCase();
    const parsed = readAttrValue(attrs, pos);
    pos = parsed.next;
    if (name === 'hidden' && (!parsed.hasValue || parsed.value.trim().toLowerCase() !== 'false')) {
      hidden = true;
    } else if (name === 'style' && parsed.hasValue && styles.length < 4) {
      styles.push(decodeEntities(parsed.value.slice(0, 600)).toLowerCase());
    }
  }
  return { hidden, style: styles.join(';') };
}

function findTagEnd(
  html: string,
  from: number,
  scanLimit: number,
): { readonly gt: number; readonly retryAt: number } {
  let cursor = from;
  let quote = '';
  while (cursor <= scanLimit) {
    const ch = html[cursor];
    if (quote) {
      if (ch === quote) {
        quote = '';
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '<') {
      return { gt: -1, retryAt: cursor };
    } else if (ch === '>') {
      return { gt: cursor, retryAt: cursor + 1 };
    }
    cursor++;
  }
  return { gt: -1, retryAt: -1 };
}

/** Scans well-formed and unclosed HTML tags in linear O(N) time. */
export function scanHtmlTags(html: string): ReadonlyArray<ScannedTag> {
  const lastGt = html.lastIndexOf('>');
  if (lastGt === -1) {
    return [];
  }
  const tags: Array<ScannedTag> = [];
  let pos = 0;
  while (pos <= lastGt) {
    const lt = html.indexOf('<', pos);
    if (lt === -1 || lt > lastGt) {
      break;
    }
    let cursor = lt + 1;
    const closing = html[cursor] === '/';
    if (closing) {
      cursor++;
    }
    if (!isAsciiLetter(html.codePointAt(cursor) ?? 0)) {
      pos = lt + 1;
      continue;
    }
    const nameStart = cursor++;
    while (cursor <= lastGt && isTagNameChar(html.codePointAt(cursor) ?? 0)) {
      cursor++;
    }
    const afterName = html[cursor];
    if (afterName !== undefined && !isSpace(afterName) && afterName !== '>' && afterName !== '/') {
      pos = lt + 1;
      continue;
    }
    const end = findTagEnd(html, cursor, Math.min(lastGt, lt + 4096));
    if (end.gt === -1) {
      pos = end.retryAt === -1 ? lt + 1 : end.retryAt;
      continue;
    }
    const rawAttrs = html.slice(cursor, end.gt);
    const trimmed = rawAttrs.trimEnd();
    const selfClosing = trimmed.endsWith('/');
    tags.push({
      closing,
      selfClosing,
      name: html.slice(nameStart, cursor).toLowerCase(),
      attrs: selfClosing ? trimmed.slice(0, -1) : rawAttrs,
      start: lt,
      end: end.gt + 1,
    });
    pos = end.gt + 1;
  }
  return tags;
}
