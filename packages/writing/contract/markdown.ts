export type MarkdownInline =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'emphasis'; readonly children: ReadonlyArray<MarkdownInline> }
  | { readonly kind: 'strong'; readonly children: ReadonlyArray<MarkdownInline> }
  | {
      readonly kind: 'link';
      readonly href: string;
      readonly children: ReadonlyArray<MarkdownInline>;
    }
  | { readonly kind: 'break' };

export type MarkdownBlock =
  | { readonly kind: 'paragraph'; readonly children: ReadonlyArray<MarkdownInline> }
  | {
      readonly kind: 'heading';
      readonly level: 1 | 2 | 3 | 4 | 5 | 6;
      readonly children: ReadonlyArray<MarkdownInline>;
    }
  | { readonly kind: 'quote'; readonly children: ReadonlyArray<MarkdownBlock> }
  | {
      readonly kind: 'list';
      readonly ordered: boolean;
      readonly start: number;
      readonly items: ReadonlyArray<ReadonlyArray<MarkdownBlock>>;
    }
  | { readonly kind: 'code'; readonly text: string; readonly language: string }
  | { readonly kind: 'thematicBreak' };

const unsafeUrlCharacters = /[\s\\\p{Cc}]/u;
const escapePattern = /\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])/gu;
const unescape = (text: string): string => text.replaceAll(escapePattern, '$1');

function safeHref(destination: string): string | undefined {
  const href = unescape(destination);
  if (!href || unsafeUrlCharacters.test(href) || href.startsWith('//')) {
    return undefined;
  }
  if (/^https?:\/\//iu.test(href)) {
    const url = URL.canParse(href) ? new URL(href) : undefined;
    return url && !url.username && !url.password ? href : undefined;
  }
  if (/^mailto:[^/]/iu.test(href) && URL.canParse(href)) {
    return href;
  }
  // A relative destination cannot declare a scheme before its first path separator.
  return /^[^/:?#]*:/u.test(href) ? undefined : href;
}

const inlineToken =
  /(?<hard> {2,}\n|\\\n)|(?<escaped>\\[!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])|(?<ticks>`+)(?<code>[\s\S]*?[^\u0060]|)\k<ticks>(?!`)|\[(?<label>(?:\\.|[^\][\\\n])+)\]\(\s*(?<destination><[^<>\n]*>|(?:[^\s()\\]|\\.|\([^\s()]*\))*)(?:\s+["'][^\n]*?["'])?\s*\)|<(?<autolink>(?:https?:\/\/|mailto:)[^<>\s]+)>|(?<mark>\*{3}|\*{2}|\*|(?<![\p{L}\p{N}])_{1,3})(?!\s)(?<formatted>[\s\S]*?\S)\k<mark>/giu;

function textNode(text: string): MarkdownInline {
  return { kind: 'text', text };
}

function formattedInline(
  groups: Readonly<globalThis.Record<string, string | undefined>>,
  childrenOf: (value: string) => ReadonlyArray<MarkdownInline>,
): ReadonlyArray<MarkdownInline> {
  const { hard, escaped, code, label, destination, autolink, mark, formatted } = groups;
  if (hard) {
    return [{ kind: 'break' }];
  }
  if (escaped) {
    return [textNode(escaped.slice(1))];
  }
  if (code !== undefined) {
    const text = code.replaceAll('\n', ' ');
    const padded = text.startsWith(' ') && text.endsWith(' ') && text.trim();
    return [{ kind: 'code', text: padded ? text.slice(1, -1) : text }];
  }
  if (label !== undefined || autolink !== undefined) {
    const target = destination ?? autolink ?? '';
    const href = safeHref(target.startsWith('<') ? target.slice(1, -1) : target);
    const children = label === undefined ? [textNode(autolink ?? '')] : childrenOf(label);
    return href ? [{ kind: 'link', href, children }] : children;
  }
  const children = childrenOf(formatted ?? '');
  if (mark?.length === 3) {
    return [{ kind: 'emphasis', children: [{ kind: 'strong', children }] }];
  }
  return [{ kind: mark?.length === 2 ? 'strong' : 'emphasis', children }];
}

function inlineOf(source: string, depth = 0): ReadonlyArray<MarkdownInline> {
  if (depth >= 16) {
    return [textNode(source)];
  }
  const result: MarkdownInline[] = [];
  let cursor = 0;
  for (const match of source.matchAll(inlineToken)) {
    const start = match.index;
    if (start > cursor) {
      result.push(textNode(source.slice(cursor, start)));
    }
    result.push(...formattedInline(match.groups ?? {}, (value) => inlineOf(value, depth + 1)));
    cursor = start + match[0].length;
  }
  if (cursor < source.length) {
    result.push(textNode(source.slice(cursor)));
  }
  return result;
}

const fence = /^ {0,3}(`{3,}|~{3,})[ \t]*(.*)$/u;
const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*?)|[ \t]*)$/u;
const thematicBreak = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/u;
const quote = /^ {0,3}> ?(.*)$/u;
const listMarker = /^( {0,3})([-+*]|\d{1,9}[.)])(?:[ \t]+|$)/u;
const indented = /^(?: {4}|\t)/u;
const setext = /^ {0,3}(=+|-+)[ \t]*$/u;
const levels = [1, 2, 3, 4, 5, 6] as const;

function startsBlock(line: string): boolean {
  return (
    !line.trim() ||
    fence.test(line) ||
    heading.test(line) ||
    thematicBreak.test(line) ||
    quote.test(line) ||
    listMarker.test(line)
  );
}

type ParsedBlock = { readonly index: number; readonly block: MarkdownBlock };
type NestedBlocks = (lines: ReadonlyArray<string>) => ReadonlyArray<MarkdownBlock>;

function listItem(
  lines: ReadonlyArray<string>,
  start: number,
  width: number,
): { readonly index: number; readonly lines: ReadonlyArray<string> } {
  const item = [(lines[start] ?? '').slice(width)];
  const padding = ' '.repeat(width);
  let index = start + 1;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (!line.trim()) {
      item.push('');
    } else if (line.startsWith(padding)) {
      item.push(line.slice(width));
    } else if (line.startsWith('\t')) {
      item.push(line.slice(1));
    } else if (item.at(-1) && !startsBlock(line)) {
      item.push(line);
    } else {
      break;
    }
    index += 1;
  }
  return { index, lines: item };
}

function listOf(
  lines: ReadonlyArray<string>,
  start: number,
  marker: RegExpExecArray,
  nested: NestedBlocks,
): ParsedBlock {
  const indent = marker[1]?.length ?? 0;
  const symbol = marker[2] ?? '-';
  const ordered = symbol.length > 1;
  const items: ReadonlyArray<MarkdownBlock>[] = [];
  let index = start;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    const next = listMarker.exec(line);
    if (
      !next ||
      next[1]?.length !== indent ||
      next[2]?.at(-1) !== symbol.at(-1) ||
      thematicBreak.test(line)
    ) {
      break;
    }
    const item = listItem(lines, index, next[0].length);
    items.push(nested(item.lines));
    ({ index } = item);
  }
  return {
    index,
    block: { kind: 'list', ordered, start: ordered ? Number(symbol.slice(0, -1)) : 1, items },
  };
}

function fencedCode(
  lines: ReadonlyArray<string>,
  start: number,
  delimiter: string,
  info: string,
): ParsedBlock {
  const end = new RegExp(`^ {0,3}${delimiter[0]}{${delimiter.length},}[ \t]*$`, 'u');
  const code: string[] = [];
  let index = start + 1;
  while (index < lines.length && !end.test(lines[index] ?? '')) {
    code.push(lines[index] ?? '');
    index += 1;
  }
  return {
    index: index + 1,
    block: { kind: 'code', text: code.join('\n'), language: info.split(/\s+/u)[0] ?? '' },
  };
}

function indentedCode(lines: ReadonlyArray<string>, start: number): ParsedBlock {
  const code: string[] = [];
  let index = start;
  while (
    index < lines.length &&
    (indented.test(lines[index] ?? '') || !(lines[index] ?? '').trim())
  ) {
    code.push((lines[index] ?? '').replace(indented, ''));
    index += 1;
  }
  return {
    index,
    block: { kind: 'code', text: code.join('\n').replace(/\n+$/u, ''), language: '' },
  };
}

function paragraphOf(lines: ReadonlyArray<string>, start: number): ParsedBlock {
  const paragraph = [(lines[start] ?? '').trimStart()];
  let index = start + 1;
  while (!startsBlock(lines[index] ?? '') && !setext.test(lines[index] ?? '')) {
    paragraph.push((lines[index] ?? '').trimStart());
    index += 1;
  }
  const children = inlineOf(paragraph.join('\n').trimEnd());
  const underline = setext.exec(lines[index] ?? '');
  return underline
    ? {
        index: index + 1,
        block: { kind: 'heading', level: underline[1]?.startsWith('=') ? 1 : 2, children },
      }
    : { index, block: { kind: 'paragraph', children } };
}

function quoteOf(lines: ReadonlyArray<string>, start: number, nested: NestedBlocks): ParsedBlock {
  const content: string[] = [];
  let index = start;
  for (let next = quote.exec(lines[index] ?? ''); next; next = quote.exec(lines[index] ?? '')) {
    content.push(next[1] ?? '');
    index += 1;
  }
  return { index, block: { kind: 'quote', children: nested(content) } };
}

function blockOf(lines: ReadonlyArray<string>, index: number, nested: NestedBlocks): ParsedBlock {
  const line = lines[index] ?? '';
  const opening = fence.exec(line);
  if (opening?.[1]) {
    return fencedCode(lines, index, opening[1], opening[2] ?? '');
  }
  const hashes = heading.exec(line);
  if (hashes?.[1]) {
    const text = (hashes[2] ?? '').replace(/(?:^|[ \t]+)#+[ \t]*$/u, '');
    const level = levels[hashes[1].length - 1] ?? 1;
    return { index: index + 1, block: { kind: 'heading', level, children: inlineOf(text) } };
  }
  if (thematicBreak.test(line)) {
    return { index: index + 1, block: { kind: 'thematicBreak' } };
  }
  if (quote.test(line)) {
    return quoteOf(lines, index, nested);
  }
  const marker = listMarker.exec(line);
  if (marker) {
    return listOf(lines, index, marker, nested);
  }
  return indented.test(line) ? indentedCode(lines, index) : paragraphOf(lines, index);
}

function blocksOf(lines: ReadonlyArray<string>, depth: number): ReadonlyArray<MarkdownBlock> {
  if (depth >= 16) {
    return [{ kind: 'paragraph', children: [textNode(lines.join('\n'))] }];
  }
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    if ((lines[index] ?? '').trim()) {
      const next = blockOf(lines, index, (children) => blocksOf(children, depth + 1));
      blocks.push(next.block);
      ({ index } = next);
    } else {
      index += 1;
    }
  }
  return blocks;
}

/** The article title is the only h1. Body headings follow the author's hierarchy without skips. */
function articleHeadings(blocks: ReadonlyArray<MarkdownBlock>): ReadonlyArray<MarkdownBlock> {
  const ancestors: number[] = [];
  function normalize(block: MarkdownBlock): MarkdownBlock {
    if (block.kind === 'heading') {
      while ((ancestors.at(-1) ?? 0) >= block.level) {
        ancestors.pop();
      }
      ancestors.push(block.level);
      return { ...block, level: levels[Math.min(ancestors.length, 5)] ?? 6 };
    }
    if (block.kind === 'quote') {
      return { ...block, children: block.children.map(normalize) };
    }
    if (block.kind === 'list') {
      return { ...block, items: block.items.map((item) => item.map(normalize)) };
    }
    return block;
  }

  return blocks.map(normalize);
}

/** Parses writing Markdown into text and allowlisted structure. Renderers must escape text. */
export function parseMarkdown(source: string): ReadonlyArray<MarkdownBlock> {
  return articleHeadings(blocksOf(source.replaceAll(/\r\n?/gu, '\n').split('\n'), 0));
}
