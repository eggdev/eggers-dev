import { heading } from '@repo/design-system/ui/web/heading';
import * as List from '@repo/design-system/ui/web/list';
import * as Table from '@repo/design-system/ui/web/table';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import type { View } from 'effect/ui';
import type { Html } from 'effect/ui/html';

/**
 * Safe, zero-dependency Markdown renderer for the public chat island.
 * Emits Effect UI design-system nodes only (never raw HTML), so model or
 * visitor text can never inject markup. Supports JD-fit verdicts,
 * headings, prose, unordered lists, compact tabular-nums GFM tables, and
 * safe inline formatting.
 */

type VerdictKind = 'strong_fit' | 'partial_fit' | 'not_a_fit';

const verdictTextClass: Readonly<globalThis.Record<VerdictKind, string>> = {
  strong_fit: 'text-success-fg',
  partial_fit: 'text-warning-fg',
  not_a_fit: 'text-error-fg',
};

function detectVerdict(line: string): VerdictKind | undefined {
  const clean = line
    .replaceAll(/^\*\*|\*\*$/gu, '')
    .trim()
    .toLowerCase();
  if (clean.startsWith('strong fit')) {
    return 'strong_fit';
  }
  if (clean.startsWith('partial fit')) {
    return 'partial_fit';
  }
  if (clean.startsWith('not a fit')) {
    return 'not_a_fit';
  }
  return undefined;
}

function safeHref(url: string): string | undefined {
  if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('mailto:')) {
    return url;
  }
  return undefined;
}

const inlinePattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/gu;

function renderInline<M>(h: Html.H<M>, content: string): (string | View.Input<M, never>)[] {
  const out: (string | View.Input<M, never>)[] = [];
  let last = 0;
  for (const match of content.matchAll(inlinePattern)) {
    const start = match.index;
    const token = match[0];
    if (start > last) {
      out.push(content.slice(last, start));
    }
    if (token.startsWith('**') && token.endsWith('**')) {
      out.push(
        h.strong.key(`b-${start}`).class('font-semibold text-fg').children(token.slice(2, -2)),
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      out.push(
        h.code
          .key(`c-${start}`)
          .class('rounded-control bg-surface-raised px-1.5 py-0.5 font-mono text-caption text-fg')
          .children(token.slice(1, -1)),
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      out.push(h.em.key(`i-${start}`).children(token.slice(1, -1)));
    } else if (token.startsWith('[')) {
      const split = token.indexOf('](');
      const label = split > 1 ? token.slice(1, split) : '';
      const rawUrl = split > 1 ? token.slice(split + 2, -1).trim() : '';
      const href = safeHref(rawUrl);
      if (label && href) {
        out.push(
          h.a
            .key(`a-${start}`)
            .attrs({
              href,
              rel: href.startsWith('http') ? 'noopener noreferrer' : undefined,
              target: href.startsWith('http') ? '_blank' : undefined,
            })
            .class(
              'underline decoration-line-strong underline-offset-3 hover:decoration-fg focus-visible:outline-2 focus-visible:outline-focus pointer-coarse:my-1 pointer-coarse:mr-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center',
            )
            .children(label),
        );
      } else {
        out.push(token);
      }
    } else {
      out.push(token);
    }
    last = start + token.length;
  }
  if (last < content.length) {
    out.push(content.slice(last));
  }
  return out;
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replaceAll(/^\||\|$/gu, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) {
    return false;
  }
  return splitTableRow(trimmed).every((cell) => /^:?-{2,}:?$/u.test(cell));
}

function renderTable<M>(
  h: Html.H<M>,
  rows: ReadonlyArray<string>,
  key: string,
): View.Input<M, never> | undefined {
  const [headerLine, sepLine, ...bodyLines] = rows;
  if (!headerLine || !sepLine || !isSeparatorRow(sepLine)) {
    return undefined;
  }
  const aligns = splitTableRow(sepLine).map((cell) => cell.endsWith(':'));
  const headers = splitTableRow(headerLine);
  return h.div.key(key).children(
    Table.table(h).children(
      Table.tableHeader(h).children(
        Table.tableRow(h).children(
          headers.map((cell, col) =>
            Table.tableHead(h)
              .key(`th-${col}`)
              .children(
                ...(aligns[col]
                  ? [h.span.class('block text-right').children(...renderInline(h, cell))]
                  : renderInline(h, cell)),
              ),
          ),
        ),
      ),
      Table.tableBody(h).children(
        bodyLines.map((rowLine, rowIdx) => {
          const cells = splitTableRow(rowLine);
          return Table.tableRow(h)
            .key(`tr-${rowIdx}`)
            .children(
              cells.map((cell, col) =>
                Table.tableCell(h)
                  .key(`td-${col}`)
                  .children(
                    ...(aligns[col]
                      ? [
                          h.span
                            .class('block text-right whitespace-nowrap')
                            .children(...renderInline(h, cell)),
                        ]
                      : renderInline(h, cell)),
                  ),
              ),
            );
        }),
      ),
    ),
  );
}

export function renderPublicMarkdown<M>(
  h: Html.H<M>,
  source: string,
  options?: { readonly streaming?: boolean },
) {
  const lines = source.trim().split('\n');
  const blocks: View.Input<M, never>[] = [];
  let index = 0;

  while (index < lines.length && lines[index]?.trim() === '') {
    index += 1;
  }
  const firstLine = lines[index]?.trim() ?? '';
  const verdict = detectVerdict(firstLine);
  if (verdict) {
    const labelText = firstLine.replaceAll(/^\*\*|\*\*$/gu, '').trim();
    blocks.push(
      h.div
        .key('verdict')
        .attr('data-verdict', verdict)
        .class('rounded-surface bg-surface px-4 py-3')
        .children(
          h.div
            .class(`font-semibold ${verdictTextClass[verdict]}`)
            .children(text(h).children(labelText)),
        ),
    );
    index += 1;
  }

  let listItems: string[] = [];
  let tableRows: string[] = [];
  let blockId = 0;

  const flushList = () => {
    if (listItems.length === 0) {
      return;
    }
    const items = listItems;
    listItems = [];
    blocks.push(
      h.div
        .key(`ul-${blockId++}`)
        .class('pl-1')
        .children(
          List.list(h).children(
            items.map((item, idx) =>
              List.listItem(h)
                .key(`li-${idx}`)
                .children(text(h).children(...renderInline(h, item))),
            ),
          ),
        ),
    );
  };

  const flushTable = () => {
    if (tableRows.length === 0) {
      return;
    }
    const rows = tableRows;
    tableRows = [];
    const node = renderTable(h, rows, `tbl-${blockId++}`);
    if (node) {
      blocks.push(node);
      return;
    }
    for (const raw of rows) {
      blocks.push(h.div.key(`p-${blockId++}`).children(text(h).children(...renderInline(h, raw))));
    }
  };

  for (; index < lines.length; index += 1) {
    const raw = lines[index] ?? '';
    const trimmed = raw.trim();
    if (!trimmed) {
      flushList();
      flushTable();
      continue;
    }
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      flushList();
      tableRows.push(trimmed);
      continue;
    }
    flushTable();

    if (/^#{2,3}\s+/u.test(trimmed)) {
      flushList();
      const labelText = trimmed.replace(/^#{2,3}\s+/u, '');
      blocks.push(
        h.div
          .key(`h-${blockId++}`)
          .class('pt-2')
          .children(heading(h, 2).children(...renderInline(h, labelText))),
      );
    } else if (/^[-*]\s+/u.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-*]\s+/u, ''));
    } else {
      flushList();
      blocks.push(
        h.div.key(`p-${blockId++}`).children(text(h).children(...renderInline(h, trimmed))),
      );
    }
  }
  flushList();
  flushTable();

  if (options?.streaming && blocks.length === 0) {
    return Typography.muted(h).children('…');
  }
  return h.div.class('public-spotlight-prose flex flex-col gap-3').children(...blocks);
}
