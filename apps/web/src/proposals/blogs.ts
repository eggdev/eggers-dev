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
    Public.publicHome(h, false, desktop, desktop ? 'today-desktop' : 'today-phone'),
    h.img
      .attrs({
        src: desktop ? studioDesktop : studioPhone,
        alt: 'Current Studio Home with workspace navigation',
      })
      .class('w-full border-t border-line'),
  );
}

function direction(h: H) {
  const id = 'a';
  return h.section
    .key(id)
    .attr('id', id)
    .class('grid grid-cols-1 gap-5 border-t border-line pt-8')
    .children(
      h.header
        .class('grid gap-1')
        .children(
          Typography.h2(h).children('Writing library'),
          badge(h, { variant: 'secondary', label: 'Adopted' }).class('justify-self-start'),
          Typography.p(h).children(
            'Recent posts in a right rail on desktop and in the site menu on phones.',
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
                Public.publicHome(h, true, desktop, key),
                Public.archive(h, key),
                Frames.studio(h, key),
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
      direction(h),
    ),
});
