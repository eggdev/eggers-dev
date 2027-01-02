import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import type { View } from 'effect/ui';
import { Html } from 'effect/ui/html';

import { DirectionFrame } from '@/src/proposals/resume-workbench-directions';
import * as Evidence from '@/src/proposals/resume-workbench-evidence';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as Sources from '@/src/proposals/resume-workbench-sources';
import * as States from '@/src/proposals/resume-workbench-states';
import * as Storage from '@/src/proposals/resume-workbench-storage';
import { renderTodayBaseline } from '@/src/proposals/resume-workbench-today';

const adoptedDirection = {
  id: 'a',
  name: 'Inline dossier',
  thesis:
    'Read the resume as one 65ch document where roles auto-sort chronologically (Present first, then latest end date, latest start date, and priority as tie-breaker) and selecting a bullet opens its draft editor, fact citation, and per-line rewrite.',
  optimizes:
    'Scanning the real resume rhythm while keeping active roles first automatically, curating bank bullets, or rewriting one line in place.',
  givesUp:
    'Unused bank facts stay tucked inside each role’s Add bullet from bank disclosure until opened.',
} as const;

const stateKinds: ReadonlyArray<States.ProposalStateKind> = [
  'empty',
  'loading',
  'load-error',
  'refresh-error',
  'refused',
  'offline',
  'no-access',
];

const navItems = [
  ['Today', '#today'],
  ['A. Inline dossier (Adopted)', '#a'],
] as const;

const GalleryModel = Schema.Struct({
  openStatesByDirection: Schema.Record(Schema.String, Schema.Boolean),
});

const GalleryMessage = UiSchema.TaggedEnum({
  ToggleStates: { directionId: Schema.String },
});

type H = Html.H<typeof GalleryMessage.Type>;

function defaultStatesOpen(): boolean {
  if (globalThis.location === undefined) {
    return false;
  }
  return new URLSearchParams(globalThis.location.search).get('states') === 'open';
}

function frame(
  h: H,
  id: string,
  desktop: boolean,
  content: View.Content<typeof GalleryMessage.Type>,
  caption?: string,
) {
  const wrapper = h.div
    .key(`${id}-scroll`)
    .class(
      desktop
        ? 'min-w-0 max-w-full overflow-x-auto pb-1'
        : 'min-w-0 max-w-full overflow-x-auto pb-1 @md:overflow-visible',
    );
  const mountedWrapper = desktop
    ? wrapper.onMount(Focus.responsiveDesktopScroller({ minWidthPx: 1024 }))
    : wrapper;
  return mountedWrapper.children(
    h.figure
      .attrs({ id, 'data-frame': id })
      .class('box-border shrink-0')
      .style({ width: desktop ? '1024px' : '390px' })
      .children(
        h.figcaption
          .class('px-4 pb-2 text-caption text-fg-muted @md:px-0')
          .children(
            caption ??
              (desktop
                ? 'Desktop (1024 px, scroll horizontally on narrow screens)'
                : 'Phone (390 px)'),
          ),
        h.div
          .class('box-border overflow-clip rounded-surface border border-line bg-bg')
          .children(content),
      ),
  );
}

function directionSection(h: H, option: typeof adoptedDirection, statesOpen: boolean) {
  const { id, name, thesis, optimizes, givesUp } = option;
  return h.section
    .key(id)
    .attr('id', id)
    .class('grid min-w-0 grid-cols-1 gap-5 border-t border-line pt-8')
    .children(
      h.header
        .class('grid max-w-4xl gap-1.5 px-4 @md:px-0')
        .children(
          h.div
            .class('flex flex-wrap items-center gap-2')
            .children(
              Typography.h2(h).children(`${id.toUpperCase()}. ${name}`),
              badge(h, { variant: 'secondary', label: 'Adopted' }),
            ),
          Typography.p(h).children(thesis),
          Typography.muted(h).children(`Optimizes: ${optimizes}`),
          Typography.muted(h).children(`Gives up: ${givesUp}`),
          Typography.p(h).children(
            'Adopted on 2027-01-02 with automatic chronological sorting (Present first, descending end date, descending start date for ties, then priority tie-breaker).',
          ),
        ),
      h.div.class('flex min-w-0 max-w-full flex-wrap items-start gap-5').children(
        frame(
          h,
          `${id}-phone`,
          false,
          DirectionFrame(h, {
            key: `${id}-phone-comp`,
            props: { frameKey: `${id}-phone`, direction: id, desktop: false },
          }),
        ),
        frame(
          h,
          `${id}-desktop`,
          true,
          DirectionFrame(h, {
            key: `${id}-desktop-comp`,
            props: { frameKey: `${id}-desktop`, direction: id, desktop: true },
          }),
        ),
      ),
      h.div.class('grid justify-items-start gap-4').children(
        h.div.class('px-4 @md:px-0').children(
          button(h, {
            variant: 'outline',
            label: statesOpen
              ? `Hide editing & state frames for ${id.toUpperCase()}`
              : `Inspect 8 editing & state frames for ${id.toUpperCase()}`,
            onPress: GalleryMessage.ToggleStates({ directionId: id }),
          }).attr('aria-expanded', statesOpen ? 'true' : 'false'),
        ),
        statesOpen &&
          h.div.class('flex min-w-0 max-w-full flex-wrap items-start gap-5').children(
            frame(
              h,
              `${id}-editing`,
              false,
              DirectionFrame(h, {
                key: `${id}-editing-comp`,
                props: {
                  frameKey: `${id}-editing`,
                  direction: id,
                  desktop: false,
                  initialSelectedId: 'bs-1',
                },
              }),
              'Active bullet draft editor (Phone 390 px)',
            ),
            ...stateKinds.map((state) =>
              frame(
                h,
                `${id}-${state}`,
                false,
                States.renderStateFrame(h, id, state, `${id}-${state}`),
                States.stateCaptions[state],
              ),
            ),
          ),
      ),
    );
}

export const ResumeWorkbenchProposal = Html.component({
  name: 'ResumeWorkbenchProposalGallery',
  props: Schema.Struct({}),
  model: GalleryModel,
  message: GalleryMessage,
}).make({
  init: () => {
    const open = defaultStatesOpen();
    return {
      openStatesByDirection: Storage.loadGalleryOpenStates({ a: open }),
    };
  },
  update: {
    ToggleStates: ($, { directionId }) => {
      const nextMap = {
        ...$.model.openStatesByDirection,
        [directionId]: !$.model.openStatesByDirection[directionId],
      };
      Storage.saveGalleryOpenStates(nextMap);
      return $.evolve({ openStatesByDirection: nextMap });
    },
  },
  view: (h, model) => {
    const evidenceReq = Sources.evidenceRequest(globalThis.location?.search ?? '');
    if (evidenceReq !== null) {
      return Evidence.renderFixtureEvidence(h, evidenceReq);
    }
    return h.main
      .class('@container mx-auto grid min-w-0 w-full grid-cols-1 gap-9 px-0 py-8 @md:px-4')
      .children(
        h.header.class('grid max-w-4xl gap-3 px-4 @md:px-0').children(
          Typography.h1(h).children('Studio resume workbench'),
          Typography.p(h).children(
            'Compare ways to edit a resume and check each line against its source. This demo uses fictional data. Edits stay in this tab and Pangram checks are simulated.',
          ),
          h.nav
            .attrs({ 'aria-label': 'Proposal directions' })
            .class('flex flex-wrap gap-2')
            .children(
              ...navItems.map(([lbl, href]) =>
                button(h, {
                  variant: 'outline',
                  element: h.a.attr('href', href),
                  label: lbl,
                }).key(href),
              ),
            ),
        ),
        h.section
          .attr('id', 'today')
          .class('grid min-w-0 grid-cols-1 gap-4 border-t border-line pt-6')
          .children(
            h.div
              .class('grid max-w-4xl gap-2 px-4 @md:px-0')
              .children(
                Typography.h2(h).children('Today'),
                Typography.muted(h).children(
                  'Every bullet sits in an always-open 3-row form box labeled Result 2 or Action 3, Write resume again takes the primary button, and role priority, bank bullets, or per-line rewrites cannot be changed on the screen.',
                ),
              ),
            h.div
              .class('flex flex-wrap items-start gap-5')
              .children(
                frame(h, 'today-phone', false, renderTodayBaseline(h, 'today-phone')),
                frame(h, 'today-desktop', true, renderTodayBaseline(h, 'today-desktop')),
              ),
          ),
        directionSection(
          h,
          adoptedDirection,
          Boolean(model.openStatesByDirection[adoptedDirection.id]),
        ),
      );
  },
});
