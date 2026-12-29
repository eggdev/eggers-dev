import { button } from '@repo/design-system/ui/web/button';
import { field } from '@repo/design-system/ui/web/field';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import type { Html } from 'effect/ui/html';

type H = Html.H<never>;

export const posts = [
  {
    title: 'What a small career site should remember',
    text: 'Keeping one record of work and giving each reader a different way into it.',
    day: 'Dec 18, 2026',
    date: '2026-12-18',
    body: 'When I used the same project in a portfolio, a resume, and an interview, I kept rewriting what happened. The details drifted each time.',
  },
  {
    title: 'The case for a boring job queue',
    text: 'A few rules that made it easier to leave slow work running overnight.',
    day: 'Dec 11, 2026',
    date: '2026-12-11',
    body: 'I wanted to see whether the next task would run, whether a retry was already queued, and when the last attempt finished. Once those three facts were visible, I spent less time digging through logs.',
  },
  {
    title: 'Making evidence easier to find',
    text: 'What I learned by tracing a resume bullet back to the project that earned it.',
    day: 'Dec 4, 2026',
    date: '2026-12-04',
    body: 'I started saving the decision beside its result and adding one link to the work. Months later, I could still explain what changed and what I did to help.',
  },
] as const;

const reading = 'mx-auto grid w-full max-w-xl gap-5 px-5 py-6';
export const textLink =
  'inline-flex min-h-11 items-center font-medium text-fg underline decoration-line underline-offset-4 transition-control duration-(--speed-quick) hover:decoration-fg';

function postRows(h: H, shown: ReadonlyArray<(typeof posts)[number]>, key: string) {
  return h.div.attrs({ role: 'list', 'aria-label': 'Posts' }).children(
    ...shown.map((post) =>
      h.div
        .key(post.date)
        .attr('role', 'listitem')
        .class('grid gap-0.5 border-b border-line py-2 last:border-b-0')
        .children(
          h.a.attr('href', `#${key}-${post.date}`).class(textLink).children(post.title),
          Typography.muted(h).children(post.text),
          h.time
            .attr('datetime', post.date)
            .class('text-caption text-fg-muted tabular-nums')
            .children(post.day),
        ),
    ),
  );
}

export function publicHome(h: H, direction: 'a' | 'b' | 'today', key: string) {
  return h.div.class('public-spotlight bg-bg text-fg').children(
    h.div.class(reading).children(
      h.header
        .class('flex flex-wrap items-center justify-between gap-x-5')
        .children(
          h.span.class('font-medium').children('Brendan Eggers'),
          h.div
            .class('flex items-center gap-4')
            .children(
              direction !== 'today' &&
                h.a.attr('href', `#${key}-writing`).class(textLink).children('Writing'),
            ),
        ),
      h.div.class('grid gap-3 py-5').children(
        h.div
          .class('grid gap-2 text-center')
          .children(
            Typography.h3(h).children('Ask Brendan anything.'),
            Typography.muted(h).children(
              'Building reliable tools for people who work with software.',
            ),
          ),
        field(h, {
          label: 'Question or job description',
          htmlFor: `${key}-question`,
          children: textarea(h).attrs({
            rows: '2',
            placeholder: 'Ask a question or paste a job description…',
          }),
        }),
        button(h, { variant: 'outline', label: 'Ask', disabled: true }).class('justify-self-end'),
      ),
      direction !== 'today' &&
        h.div
          .id(`${key}-writing`)
          .class('grid gap-1 border-t border-line pt-4')
          .children(
            Typography.h4(h).children(direction === 'a' ? 'Writing' : 'Latest post'),
            postRows(h, direction === 'a' ? posts : posts.slice(0, 1), key),
            h.a.attr('href', `#${key}-archive`).class(textLink).children('Browse all posts'),
          ),
    ),
  );
}

export function archive(h: H, key: string) {
  return h.div.class('public-spotlight bg-bg text-fg').children(
    h.div
      .id(`${key}-archive`)
      .class(reading)
      .children(
        Typography.h3(h).children('All posts'),
        postRows(h, posts, key),
        ...posts.map((post, index) =>
          h.article
            .key(post.date)
            .id(`${key}-${post.date}`)
            .class('grid gap-3 border-t border-line pt-5')
            .children(
              h.a.attr('href', `#${key}-archive`).class(textLink).children('Back to writing'),
              Typography.h4(h).children(post.title),
              h.time
                .attr('datetime', post.date)
                .class('text-caption text-fg-muted tabular-nums')
                .children(post.day),
              Typography.lead(h).children(post.text),
              text(h).children(post.body),
              index === 0 &&
                text(h).children(
                  'Now I write down what changed, what led to the decision, and what I can point to afterward.',
                ),
            ),
        ),
      ),
  );
}
