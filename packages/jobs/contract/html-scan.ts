/**
 * Length-preserving ASCII case-folding and strict O(N) HTML scanners, attribute
 * isolators, and CSS-hiding helpers shared across contract and server checks.
 */

export type ScannedTag = {
  readonly closing: boolean;
  readonly selfClosing: boolean;
  readonly name: string;
  readonly attrs: string;
  readonly start: number;
  readonly end: number;
};

/**
 * Lowercases ASCII `A`–`Z` only so UTF-16 code-unit offsets stay identical across
 * strings containing Unicode characters like `İ` (`U+0130`).
 */
export const asciiLower = (value: string): string =>
  value.replaceAll(/[A-Z]/gu, (ch) => String.fromCodePoint((ch.codePointAt(0) ?? 0) + 32));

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

function decodeBasicEntities(value: string): string {
  return value.replaceAll(
    /&(#x[0-9a-f]+|#[0-9]+|colon|semi|tab|newline);/giu,
    (whole, body: string) => {
      const lower = asciiLower(body);
      if (lower.startsWith('#x')) {
        const code = Number.parseInt(lower.slice(2), 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10_ff_ff
          ? String.fromCodePoint(code)
          : '';
      }
      if (lower.startsWith('#')) {
        const code = Math.trunc(Number(lower.slice(1)));
        return Number.isFinite(code) && code > 0 && code <= 0x10_ff_ff
          ? String.fromCodePoint(code)
          : '';
      }
      if (lower === 'colon') {
        return ':';
      }
      if (lower === 'semi') {
        return ';';
      }
      return lower === 'tab' || lower === 'newline' ? ' ' : whole;
    },
  );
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
export function parseAttributes(
  attrs: string,
  decode: (value: string) => string = decodeBasicEntities,
): {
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
    const name = asciiLower(attrs.slice(nameStart, pos));
    const parsed = readAttrValue(attrs, pos);
    pos = parsed.next;
    if (name === 'hidden' && (!parsed.hasValue || asciiLower(parsed.value.trim()) !== 'false')) {
      hidden = true;
    } else if (name === 'style' && parsed.hasValue && styles.length < 4) {
      styles.push(asciiLower(decode(parsed.value.slice(0, 600))));
    }
  }
  return { hidden, style: styles.join(';') };
}

export const cssHiddenRe =
  /(?:^|[;\s])(?:display\s*:\s*none\b(?:\s*!important)?|visibility\s*:\s*(?:hidden|collapse)\b(?:\s*!important)?|opacity\s*:\s*0(?:\.0+)?(?:\s*!important)?(?:\s*;|\s*$)|font-size\s*:\s*(?:0(?:\.0+)?(?:px|pt|em|rem|%)?|(?:0?\.\d+|1)(?:px|pt))(?:\s*!important)?(?:\s*;|\s*$)|color\s*:\s*(?:transparent|rgba\([^)]{1,40},\s*0(?:\.0+)?\s*\)|hsla\([^)]{1,40},\s*0(?:\.0+)?\s*\))(?:\s*!important)?|clip-path\s*:\s*inset\(\s*100%|(?:text-indent|left|margin-left)\s*:\s*-\d{3,6}px)/u;

export const isZeroBoxHidden = (style: string) =>
  /(?:^|[;\s])(?:max-)?height\s*:\s*0(?:\.0+)?(?:px)?(?:\s*!important)?(?:\s*;|\s*$)/u.test(
    style,
  ) && /(?:^|[;\s])overflow\s*:\s*hidden\b/u.test(style);

type QuoteScanState = { noDouble: boolean; noSingle: boolean };

function advanceQuoted(
  html: string,
  quote: string,
  cursor: number,
  lastGt: number,
  state: QuoteScanState,
): number {
  const exhausted = quote === '"' ? state.noDouble : state.noSingle;
  if (!exhausted) {
    const close = html.indexOf(quote, cursor + 1);
    if (close !== -1 && close <= lastGt) {
      return close + 1;
    }
    if (quote === '"') {
      state.noDouble = true;
    } else {
      state.noSingle = true;
    }
  }
  return cursor + 1;
}

function findTagEnd(
  html: string,
  from: number,
  lastGt: number,
  state: QuoteScanState,
): { readonly gt: number; readonly nextPos: number } {
  let cursor = from;
  while (cursor <= lastGt) {
    const ch = html[cursor];
    if (ch === '"' || ch === "'") {
      cursor = advanceQuoted(html, ch, cursor, lastGt, state);
      continue;
    }
    if (ch === '<') {
      return { gt: -1, nextPos: cursor };
    }
    if (ch === '>') {
      return { gt: cursor, nextPos: cursor + 1 };
    }
    cursor++;
  }
  return { gt: -1, nextPos: lastGt + 1 };
}

/** Scans well-formed and unclosed HTML tags in strict O(N) time without attribute length caps. */
export function scanHtmlTags(html: string): ReadonlyArray<ScannedTag> {
  const lastGt = html.lastIndexOf('>');
  if (lastGt === -1) {
    return [];
  }
  const tags: Array<ScannedTag> = [];
  const state: QuoteScanState = { noDouble: false, noSingle: false };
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
    const end = findTagEnd(html, cursor, lastGt, state);
    if (end.gt === -1) {
      pos = end.nextPos;
      continue;
    }
    const rawAttrs = html.slice(cursor, end.gt);
    const trimmed = rawAttrs.trimEnd();
    const selfClosing = trimmed.endsWith('/');
    tags.push({
      closing,
      selfClosing,
      name: asciiLower(html.slice(nameStart, cursor)),
      attrs: selfClosing ? trimmed.slice(0, -1) : rawAttrs,
      start: lt,
      end: end.gt + 1,
    });
    pos = end.gt + 1;
  }
  return tags;
}

/** Whether arbitrary input contains an HTML comment or an attribute/CSS-hidden HTML tag. */
export function hasHiddenHtmlMarkup(value: string): boolean {
  if (value.includes('<!--')) {
    return true;
  }
  if (!value.includes('<') || !value.includes('>')) {
    return false;
  }
  return scanHtmlTags(value).some((tag) => {
    if (tag.closing) {
      return false;
    }
    const { hidden, style } = parseAttributes(tag.attrs);
    return hidden || cssHiddenRe.test(style) || isZeroBoxHidden(style);
  });
}

function findDroppedCloseEnd(lower: string, name: string, from: number): number {
  const token = `</${name}`;
  let at = lower.indexOf(token, from);
  while (at !== -1) {
    const cursor = skipSpaces(lower, at + token.length);
    if (lower[cursor] === '>') {
      return cursor + 1;
    }
    at = lower.indexOf(token, at + token.length);
  }
  return -1;
}

function matchDroppedOpener(
  lower: string,
  start: number,
  lastGt: number,
  names: ReadonlySet<string>,
  state: QuoteScanState,
):
  | {
      readonly closing: boolean;
      readonly selfClosing: boolean;
      readonly name: string;
      readonly end: number;
    }
  | { readonly retryAt: number } {
  let cursor = start + 1;
  const closing = lower[cursor] === '/';
  if (closing) {
    cursor++;
  }
  const nameStart = cursor;
  while (
    cursor <= lastGt &&
    cursor - nameStart <= 32 &&
    isTagNameChar(lower.codePointAt(cursor) ?? 0)
  ) {
    cursor++;
  }
  const name = lower.slice(nameStart, cursor);
  const after = lower[cursor];
  if (!names.has(name) || (after !== '>' && after !== '/' && !isSpace(after))) {
    return { retryAt: start + 1 };
  }
  const end = findTagEnd(lower, cursor, lastGt, state);
  if (end.gt === -1) {
    return { retryAt: end.nextPos };
  }
  const selfClosing = lower.slice(cursor, end.gt).trimEnd().endsWith('/') || name === 'embed';
  return { closing, selfClosing, name, end: end.gt + 1 };
}

/** Removes dropped blocks (`<script>...</script>`, `<style>...</style>`, `<form>...</form>`) in O(N). */
export function stripDroppedElements(html: string, names: ReadonlySet<string>): string {
  const lastGt = html.lastIndexOf('>');
  if (lastGt === -1) {
    return html;
  }
  const lower = asciiLower(html);
  const state: QuoteScanState = { noDouble: false, noSingle: false };
  const out: Array<string> = [];
  let copied = 0;
  let nextLt = lower.indexOf('<');
  while (nextLt !== -1 && nextLt <= lastGt) {
    const opener = matchDroppedOpener(lower, nextLt, lastGt, names, state);
    if ('retryAt' in opener) {
      nextLt = lower.indexOf('<', opener.retryAt);
      continue;
    }
    let { end } = opener;
    if (!opener.closing && !opener.selfClosing) {
      const closeEnd = findDroppedCloseEnd(lower, opener.name, opener.end);
      end = closeEnd === -1 ? html.length : closeEnd;
    }
    out.push(html.slice(copied, nextLt), ' ');
    copied = end;
    nextLt = lower.indexOf('<', end);
  }
  if (copied === 0) {
    return html;
  }
  out.push(html.slice(copied));
  return out.join('');
}
