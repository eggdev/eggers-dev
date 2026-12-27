import * as HtmlScan from '@repo/jobs/contract/html-scan';
import * as Jobs from '@repo/jobs/contract/jobs';

/**
 * Posting text comes from a third party, so the server never keeps it as
 * HTML. `textOf` turns the HTML of a board into plain text: it drops the
 * contents of each element that is not text (a script, a style, a frame, a
 * form), keeps a line break for each block, drops every other tag with its
 * attributes, and decodes the entities. The screen shows the result as text,
 * so no markup of a posting can run in the studio. The text is cut to the
 * longest posting the record takes.
 */

/** Elements whose contents are never text: they go with what is inside them. */
export const dropped = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'head',
  'title',
  'form',
  'select',
  'textarea',
  'button',
]);

/** Elements inside a line, which join their text to the words around them. */
const inline = new Set([
  'a',
  'abbr',
  'b',
  'code',
  'em',
  'font',
  'i',
  'mark',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
]);

/** Elements that end a line of text. */
const blocks = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'br',
  'dd',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'tr',
  'ul',
]);

const named: Readonly<globalThis.Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00A0',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
  times: '×',
};

export const isHiddenCode = (code: number) =>
  (code >= 0x20_2a && code <= 0x20_2e) ||
  (code >= 0x20_66 && code <= 0x20_69) ||
  code === 0x06_1c ||
  (code >= 0x20_0b && code <= 0x20_0f) ||
  (code >= 0x20_60 && code <= 0x20_64) ||
  code === 0xfe_ff ||
  code === 0x00_ad ||
  (code >= 0x0e_00_00 && code <= 0x0e_00_7f);

/** A code point that is safe to show: not a control, surrogate, tag, bidi or zero-width char. */
function shownCharacter(code: number): string {
  const control = code < 0x20 && code !== 0x09 && code !== 0x0a;
  const separator = code === 0x20_28 || code === 0x20_29;
  if (
    !Number.isFinite(code) ||
    control ||
    separator ||
    isHiddenCode(code) ||
    (code >= 0x7f && code < 0xa0)
  ) {
    return '';
  }
  if (code > 0x10_ff_ff || (code >= 0xd8_00 && code <= 0xdf_ff)) {
    return '';
  }
  return String.fromCodePoint(code);
}

const isUsableCode = (code: number) =>
  Number.isFinite(code) && code > 0 && code <= 0x10_ff_ff && !(code >= 0xd8_00 && code <= 0xdf_ff);

/** Decodes entities without stripping Unicode Tags/Bidi/zero-width so callers can inspect stealth text first. */
export function decodeRawEntities(value: string): string {
  return value.replaceAll(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/giu, (whole, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16);
      return isUsableCode(code) ? String.fromCodePoint(code) : '';
    }
    if (body.startsWith('#')) {
      const code = Math.trunc(Number(body.slice(1)));
      return isUsableCode(code) ? String.fromCodePoint(code) : '';
    }
    return named[body.toLowerCase()] ?? whole;
  });
}

/** Decodes the entities of a text once: `&amp;` becomes `&`, `&#60;` becomes `<`. */
export function decodeEntities(text: string): string {
  return text.replaceAll(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/giu, (whole, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      return shownCharacter(Number.parseInt(body.slice(2), 16));
    }
    if (body.startsWith('#')) {
      return shownCharacter(Math.trunc(Number(body.slice(1))));
    }
    return named[body.toLowerCase()] ?? whole;
  });
}

/** Drops each control character and each line or paragraph separator that the screen cannot show. */
function withoutControls(text: string): string {
  return [...text]
    .filter((character) => shownCharacter(character.codePointAt(0) ?? 0) !== '')
    .join('');
}

/** Collapses the spaces of each line, and leaves at most one empty line between two lines. */
function tidy(text: string): string {
  return text
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .split('\n')
    .map((line) => line.replaceAll(/[ \t\f\v ]+/gu, ' ').trim())
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim();
}

/** Cuts a text to the longest posting, at the end of a word, with an ellipsis. */
function capped(text: string, max: number = Jobs.jobsLimits.posting): string {
  if (text.length <= max) {
    return text;
  }
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.8 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Plain text from a third party, made safe to keep: no control characters, tidy lines, capped. */
export function plainText(text: string, max: number = Jobs.jobsLimits.posting): string {
  return capped(tidy(withoutControls(text)), max);
}

function tagReplacement(closing: boolean, name: string): string {
  if (name === 'li' && !closing) {
    return '\n• ';
  }
  if (inline.has(name)) {
    return '';
  }
  return blocks.has(name) ? '\n' : ' ';
}

/**
 * The text of an HTML fragment. A comment, a dropped element with its
 * contents, and every tag go; each block ends its line; a list item starts
 * with a bullet. An unclosed dropped element drops the rest of the text.
 */
export function textOf(html: string, max: number = Jobs.jobsLimits.posting): string {
  const withoutComments = html.replaceAll(/<!--[\s\S]*?(?:-->|$)/gu, '');
  const stripped = HtmlScan.stripDroppedElements(withoutComments, dropped);
  const tags = HtmlScan.scanHtmlTags(stripped);
  const parts: string[] = [];
  let cursor = 0;
  for (const tag of tags) {
    if (tag.start > cursor) {
      parts.push(stripped.slice(cursor, tag.start));
    }
    parts.push(tagReplacement(tag.closing, tag.name));
    cursor = tag.end;
  }
  const tail = stripped.slice(cursor);
  const lastLt = tail.lastIndexOf('<');
  parts.push(
    lastLt !== -1 && /^<[a-z!/?]/iu.test(tail.slice(lastLt)) ? tail.slice(0, lastLt) : tail,
  );
  return plainText(decodeEntities(parts.join('')), max);
}
