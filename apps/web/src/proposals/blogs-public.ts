import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { field } from '@repo/design-system/ui/web/field';
import { icon } from '@repo/design-system/ui/web/icon';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import type { Html } from 'effect/ui/html';
import { Menu, X } from 'lucide';

type H = Html.H<never>;

export const posts = [
  {
    title: 'The things I keep in a handoff',
    text: 'What helped me pick up a project again after a week away.',
    day: 'Dec 26, 2026',
    date: '2026-12-26',
    body: 'A short note on what changed and one command to reproduce the result made the handoff useful a week later.',
  },
  {
    title: 'When a dashboard earns its place',
    text: 'A practical test for deciding whether a recurring task needs its own screen.',
    day: 'Dec 22, 2026',
    date: '2026-12-22',
    body: 'I look for the decision someone repeats every day. If the screen cannot help them make it faster, it is probably a report.',
  },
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

function writingLinks(h: H, key: string) {
  return h.div.class('grid gap-2').children(
    Typography.h4(h).children('Writing'),
    h.div.attrs({ role: 'list', 'aria-label': 'Recent posts' }).children(
      ...posts.slice(0, 5).map((post) =>
        h.div
          .key(post.date)
          .attr('role', 'listitem')
          .class('border-b border-line last:border-b-0')
          .children(h.a.attr('href', `#${key}-${post.date}`).class(textLink).children(post.title)),
      ),
    ),
    h.a.attr('href', `#${key}-archive`).class(textLink).children('All writing'),
  );
}

export function publicHome(h: H, writing: boolean, desktop: boolean, key: string) {
  return h.div.class('public-spotlight bg-bg text-fg').children(
    h.div
      .class(
        writing && desktop
          ? 'mx-auto grid w-full max-w-4xl gap-4 px-5 py-6'
          : `relative ${reading}`,
      )
      .children(
        h.header.class('relative flex min-h-11 items-center justify-between gap-3').children(
          h.span.class('font-medium').children('Brendan Eggers'),
          writing &&
            !desktop &&
            collapsible(h, {
              key: `${key}-menu`,
              view: (menu) =>
                menu.root().children(
                  menu
                    .trigger()
                    .class('flex min-h-11 min-w-11 items-center justify-center rounded-control')
                    .attr('aria-label', menu.open ? 'Close menu' : 'Open menu')
                    .children(icon(h, { icon: menu.open ? X : Menu, size: 20 })),
                  menu
                    .content()
                    .class('absolute inset-x-0 top-full z-10 mt-2 bg-bg px-5 pb-4')
                    .children(writingLinks(h, key)),
                ),
            }),
        ),
        h.div
          .class(writing && desktop ? 'grid grid-cols-3 items-start gap-8' : 'grid relative')
          .children(
            h.div
              .class(writing && desktop ? 'col-span-2 grid min-w-0 gap-3 py-5' : 'grid gap-3 py-5')
              .children(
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
                button(h, { variant: 'outline', label: 'Ask', disabled: true }).class(
                  'justify-self-end',
                ),
              ),
            writing && desktop && h.aside.class('min-w-0').children(writingLinks(h, key)),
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
