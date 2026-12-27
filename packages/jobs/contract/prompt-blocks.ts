import * as HtmlScan from '@repo/jobs/contract/html-scan';

/**
 * Linear O(N) scanner for model-control blocks (`<system>...</system>`,
 * `<assistant>...</assistant>`, `[INST]...[/INST]`, `<<SYS>>...<</SYS>>`)
 * without regex backtracking across unclosed delimiters.
 */

const controlTags = [
  'function_call',
  'instructions',
  'instruction',
  'developer',
  'tool_call',
  'assistant',
  'system',
  'prompt',
] as const;

const isTagBoundary = (ch: string | undefined) =>
  ch === '>' || ch === '/' || ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';

function matchTagOpener(
  lower: string,
  at: number,
): { readonly end: number; readonly tag: string } | null {
  const scanLimit = Math.min(lower.length, at + 52);
  for (const tag of controlTags) {
    const boundaryAt = at + 1 + tag.length;
    if (lower.startsWith(tag, at + 1) && isTagBoundary(lower[boundaryAt])) {
      for (let cursor = boundaryAt; cursor < scanLimit; cursor++) {
        if (lower[cursor] === '>') {
          return { end: cursor + 1, tag };
        }
      }
      return null;
    }
  }
  return null;
}

function findCloseTagEnd(lower: string, tag: string, from: number, noClose: Set<string>): number {
  const token = `</${tag}`;
  if (noClose.has(token)) {
    return -1;
  }
  let at = lower.indexOf(token, from);
  while (at !== -1) {
    let cursor = at + token.length;
    while (cursor < lower.length && /\s/u.test(lower[cursor] ?? '')) {
      cursor++;
    }
    if (lower[cursor] === '>') {
      return cursor + 1;
    }
    at = lower.indexOf(token, at + token.length);
  }
  noClose.add(token);
  return -1;
}

function findLiteralCloseEnd(
  lower: string,
  closeToken: string,
  from: number,
  noClose: Set<string>,
): number {
  if (noClose.has(closeToken)) {
    return -1;
  }
  const idx = lower.indexOf(closeToken, from);
  if (idx === -1) {
    noClose.add(closeToken);
    return -1;
  }
  return idx + closeToken.length;
}

function findBlockCloseEnd(lower: string, at: number, noClose: Set<string>): number {
  if (lower.startsWith('[inst]', at)) {
    return findLiteralCloseEnd(lower, '[/inst]', at + 6, noClose);
  }
  if (lower.startsWith('<<sys>>', at)) {
    return findLiteralCloseEnd(lower, '<</sys>>', at + 7, noClose);
  }
  if (lower[at] === '<') {
    const opener = matchTagOpener(lower, at);
    return opener ? findCloseTagEnd(lower, opener.tag, opener.end, noClose) : -1;
  }
  return -1;
}

/**
 * Strips balanced model-control delimiter blocks and returns the captured spans
 * in linear O(N) worst-case time even on adversarial unclosed inputs.
 */
export function stripControlBlocks(raw: string): {
  readonly cleaned: string;
  readonly blocks: ReadonlyArray<string>;
} {
  const lower = HtmlScan.asciiLower(raw);
  const noClose = new Set<string>();
  const out: string[] = [];
  const blocks: string[] = [];
  let copied = 0;
  let pos = 0;
  let nextLt = raw.indexOf('<');
  let nextBr = raw.indexOf('[');
  while (pos < raw.length) {
    if (nextLt !== -1 && nextLt < pos) {
      nextLt = raw.indexOf('<', pos);
    }
    if (nextBr !== -1 && nextBr < pos) {
      nextBr = raw.indexOf('[', pos);
    }
    if (nextLt === -1 && nextBr === -1) {
      break;
    }
    let at = nextLt;
    if (nextLt === -1 || (nextBr !== -1 && nextBr < nextLt)) {
      at = nextBr;
    }
    const closeEnd = findBlockCloseEnd(lower, at, noClose);
    if (closeEnd === -1) {
      pos = at + 1;
      continue;
    }
    out.push(raw.slice(copied, at));
    blocks.push(raw.slice(at, closeEnd));
    copied = closeEnd;
    pos = closeEnd;
  }
  if (copied === 0) {
    return { cleaned: raw, blocks };
  }
  out.push(raw.slice(copied));
  return { cleaned: out.join(''), blocks };
}
