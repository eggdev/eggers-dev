import studioDesktop from '@features/studio/journeys/__screenshots__/studio-home-desktop-dark.png?url';
import studioPhone from '@features/studio/journeys/__screenshots__/studio-home-mobile-dark.png?url';
import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import { Html } from 'effect/ui/html';

import * as Frames from '@/src/proposals/blogs-frames';
import * as Public from '@/src/proposals/blogs-public';

const directions = [
  {
    id: 'a',
    name: 'Writing library',
    thesis: 'Give writing a home and put the Studio post list one click from the editor.',
    gains: 'Readers can scan several posts, and the owner can find a draft before opening it.',
    cost: 'Continuing a draft takes an extra click.',
  },
  {
    id: 'b',
    name: 'Latest first',
    thesis: 'Lead with one story on the public page and keep drafts beside the Studio editor.',
    gains: 'Visitors get one clear starting point, and the owner can resume writing quickly.',
    cost: 'Older posts get less space on the homepage, and the editor shares desktop width with the list.',
  },
] as const;

type H = Html.H<never>;

function frame(
  h: H,
  id: string,
  desktop: boolean,
  content: ReturnType<typeof Frames.studioState>,
  caption?: string,
) {
  return h.figure
    .key(id)
    .attrs({ id, 'data-frame': id })
    .class('w-full')
    .style({ width: desktop ? '1024px' : '390px', maxWidth: '100%' })
    .children(
      h.figcaption
        .class('pb-2 text-caption text-fg-muted')
        .children(caption ?? (desktop ? 'Desktop' : 'Phone')),
      h.div.class('overflow-hidden rounded-surface border border-line bg-bg').children(content),
    );
}

function baseline(h: H, desktop: boolean) {
  return h.div.class('grid').children(
    Public.publicHome(h, 'today', desktop ? 'today-desktop' : 'today-phone'),
    h.img
      .attrs({
        src: desktop ? studioDesktop : studioPhone,
        alt: 'Current Studio Home with workspace navigation',
      })
      .class('w-full border-t border-line'),
  );
}

function direction(h: H, { id, name, thesis, gains, cost }: (typeof directions)[number]) {
  return h.section
    .key(id)
    .attr('id', id)
    .class('grid grid-cols-1 gap-5 border-t border-line pt-8')
    .children(
      h.header
        .class('grid gap-1')
        .children(
          Typography.h2(h).children(`${id.toUpperCase()}. ${name}`),
          Typography.p(h).children(thesis),
          Typography.muted(h).children(`Optimizes: ${gains}`),
          Typography.muted(h).children(`Trade-off: ${cost}`),
          id === 'a' &&
            badge(h, { variant: 'secondary', label: 'Recommended' }).class('justify-self-start'),
          id === 'a' &&
            Typography.p(h).children(
              'Recommended for returning to existing drafts and finding earlier posts.',
            ),
        ),
      h.div.class('flex flex-wrap items-start gap-5').children(
        ...[true, false].map((desktop) => {
          const suffix = desktop ? 'desktop' : 'phone';
          const key = `${id}-${suffix}`;
          return frame(
            h,
            key,
            desktop,
            h.div
              .class('grid divide-y divide-line')
              .children(
                Public.publicHome(h, id, key),
                Public.archive(h, key),
                Frames.studio(h, id, desktop, key),
              ),
          );
        }),
      ),
      h.div.class('flex flex-wrap items-start gap-5').children(
        ...(['empty', 'loading', 'retry', 'refused', 'private'] as const).map((state) =>
          frame(
            h,
            `${id}-${state}`,
            false,
            Frames.studioState(h, state, `${id}-${state}`),
            {
              empty: 'Empty list',
              loading: 'Loading posts',
              retry: 'Load failed',
              refused: 'Save refused',
              private: 'Studio access',
            }[state],
          ),
        ),
      ),
    );
}

export const WritingProposal = Html.component({
  name: 'WritingProposalGallery',
  props: Schema.Struct({}),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({}),
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.main.class('mx-auto grid w-full grid-cols-1 gap-9 px-4 py-8').children(
      h.header.class('grid gap-2').children(
        Typography.h1(h).children('Writing on Eggers.dev'),
        Typography.p(h).children(
          'Write and publish posts in Studio so visitors can read them on Eggers.dev.',
        ),
        h.nav.class('flex flex-wrap gap-2').children(
          ...[
            ['Today', '#today'],
            ['A. Writing library', '#a'],
            ['B. Latest first', '#b'],
          ].map(([label, href]) =>
            button(h, { variant: 'outline', element: h.a.attr('href', href), label }),
          ),
        ),
      ),
      h.section
        .attr('id', 'today')
        .class('grid grid-cols-1 gap-4')
        .children(
          Typography.h2(h).children('Today'),
          Typography.muted(h).children(
            'The public page has a profile and chat. Studio has no writing editor.',
          ),
          h.div
            .class('flex flex-wrap items-start gap-5')
            .children(
              frame(h, 'today-desktop', true, baseline(h, true)),
              frame(h, 'today-phone', false, baseline(h, false)),
            ),
        ),
      ...directions.map((option) => direction(h, option)),
      Typography.h2(h).children('Which direction fits how you want to write and publish, A or B?'),
    ),
});
