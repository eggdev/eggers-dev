import { separator } from '@repo/design-system/ui/web/separator';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Markdown from '@repo/writing/contract/markdown';
import { Match } from 'effect';
import type { View } from 'effect/ui';
import type { Html } from 'effect/ui/html';

function inline<M>(
  h: Html.H<M>,
  nodes: ReadonlyArray<Markdown.MarkdownInline>,
): (string | View.Input<M, never>)[] {
  return nodes.map((node, index) =>
    Match.value(node).pipe(
      Match.discriminatorsExhaustive('kind')({
        text: ({ text: value }) => value,
        code: ({ text: value }) => Typography.inlineCode(h).key(String(index)).children(value),
        break: () => h.br.key(String(index)),
        emphasis: ({ children }) => h.em.key(String(index)).children(...inline(h, children)),
        strong: ({ children }) => h.strong.key(String(index)).children(...inline(h, children)),
        link: ({ href, children }) =>
          h.a
            .key(String(index))
            .attrs({ href, target: '_blank', rel: 'noopener noreferrer' })
            .class('underline underline-offset-4')
            .children(...inline(h, children)),
      }),
    ),
  );
}

function blocks<M>(
  h: Html.H<M>,
  nodes: ReadonlyArray<Markdown.MarkdownBlock>,
): View.Content<M, never>[] {
  return nodes.map((node, index) => {
    const key = String(index);
    return Match.value(node).pipe(
      Match.discriminatorsExhaustive('kind')({
        paragraph: ({ children }) =>
          text(h)
            .key(key)
            .children(...inline(h, children)),
        heading: ({ level, children }) => {
          const headings = { 2: Typography.h2, 3: Typography.h3 };
          const heading = level === 2 || level === 3 ? headings[level](h) : Typography.h4(h);
          return heading.key(key).children(...inline(h, children));
        },
        quote: ({ children }) =>
          Typography.blockquote(h)
            .key(key)
            .children(...blocks(h, children)),
        code: ({ text: value }) =>
          h.div.key(key).class('overflow-x-auto').children(Typography.code(h).children(value)),
        thematicBreak: () => separator(h).key(key),
        list: ({ items, ordered, start }) =>
          h.div
            .key(key)
            .attr('role', 'list')
            .class('grid gap-2')
            .children(
              ...items.map((item, position) =>
                h.div
                  .key(String(position))
                  .attr('role', 'listitem')
                  .class('flex gap-2')
                  .children(
                    h.span
                      .attr('aria-hidden', 'true')
                      .class('text-label tabular-nums')
                      .children(ordered ? `${start + position}.` : '•'),
                    h.div.class('grid min-w-0 gap-1').children(...blocks(h, item)),
                  ),
              ),
            ),
      }),
    );
  });
}

export function preview<M>(h: Html.H<M>, title: string, summary: string, source: string) {
  return h.article
    .class('grid gap-4 break-words')
    .children(
      Typography.h1(h).children(title || 'Untitled draft'),
      summary && Typography.lead(h).children(summary),
      ...blocks(h, Markdown.parseMarkdown(source)),
    );
}
