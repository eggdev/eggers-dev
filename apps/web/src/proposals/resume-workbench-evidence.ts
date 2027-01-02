import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Effect, Schema, Stream } from 'effect';
import { Component, Mount } from 'effect/ui';
import type { Html } from 'effect/ui/html';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as Shared from '@/src/proposals/resume-workbench-shared';
import * as Sources from '@/src/proposals/resume-workbench-sources';

function isCleanWorkbenchGalleryUrl(rawUrl: string): boolean {
  if (rawUrl === '' || !URL.canParse(rawUrl)) {
    return false;
  }
  const parsed = new URL(rawUrl);
  const loc = globalThis.location;
  if (loc !== undefined && parsed.origin !== loc.origin) {
    return false;
  }
  return (
    parsed.pathname === Sources.galleryPath &&
    !parsed.searchParams.has('evidence') &&
    !parsed.searchParams.has('unrelated')
  );
}

function readAdjacentNavigationUrl(): string | null {
  if (!('navigation' in globalThis)) {
    return null;
  }
  const nav = globalThis.navigation;
  if (
    typeof nav !== 'object' ||
    nav === null ||
    !('entries' in nav) ||
    typeof nav.entries !== 'function'
  ) {
    return null;
  }
  const currentEntry = 'currentEntry' in nav ? nav.currentEntry : null;
  const idx =
    typeof currentEntry === 'object' &&
    currentEntry !== null &&
    'index' in currentEntry &&
    typeof currentEntry.index === 'number'
      ? currentEntry.index
      : -1;
  if (idx <= 0) {
    return '';
  }
  const list: unknown = nav.entries();
  if (!globalThis.Array.isArray(list)) {
    return '';
  }
  const prev: unknown = list[idx - 1];
  return typeof prev === 'object' && prev !== null && 'url' in prev && typeof prev.url === 'string'
    ? prev.url
    : '';
}

function adjacentEntryIsWorkbenchGallery(adjacentHashClean: boolean): boolean {
  const navPrevUrl = readAdjacentNavigationUrl();
  if (navPrevUrl !== null) {
    return isCleanWorkbenchGalleryUrl(navPrevUrl);
  }
  if (!adjacentHashClean || (globalThis.history?.length ?? 0) <= 1) {
    return false;
  }
  return isCleanWorkbenchGalleryUrl(globalThis.document?.referrer ?? '');
}

const historyBackMount = Mount.make(
  'ResumeWorkbenchEvidenceBack',
  { args: Schema.Struct({}) },
  (node: unknown, _initial, changes) =>
    Effect.gen(function* () {
      if (!(node instanceof HTMLElement)) {
        return Component.noop;
      }
      let adjacentHashClean = true;
      const onHashChange = () => {
        adjacentHashClean = false;
      };
      const onClick = (event: MouseEvent) => {
        if (adjacentEntryIsWorkbenchGallery(adjacentHashClean)) {
          event.preventDefault();
          globalThis.history.back();
        }
      };
      globalThis.addEventListener('hashchange', onHashChange);
      node.addEventListener('click', onClick);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          globalThis.removeEventListener('hashchange', onHashChange);
          node.removeEventListener('click', onClick);
        }),
      );
      yield* Stream.runDrain(changes);
      return Component.noop;
    }).pipe(Effect.scoped),
);

export function renderFixtureEvidence<Msg>(h: Html.H<Msg>, req: Sources.EvidenceRequest) {
  const backButton = button(h, {
    variant: 'outline',
    element: h.a.attrs({ href: Sources.buildGalleryReturnHref(req) }),
    label: 'Back to resume workbench',
  }).onMount(historyBackMount({}));

  if (req.kind === 'profile') {
    return h.main.class('mx-auto grid min-w-0 max-w-xl gap-5 px-4 py-8').children(
      h.div
        .class('flex flex-wrap items-center justify-between gap-2')
        .children(
          backButton,
          Shared.metaPills(h, 'ev-profile-meta', [
            'Prototype fixture',
            'Live route: /studio/profile#profile-identity',
          ]),
        ),
      h.section
        .attrs({ id: 'profile-identity', tabindex: '-1' })
        .class(
          'grid gap-3 rounded-surface border border-line bg-surface p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg',
        )
        .onMount(Focus.focusTargetMount({ active: true, seq: 1 }))
        .children(
          h.div
            .class('flex flex-wrap items-center justify-between gap-2')
            .children(
              Shared.screenTitle(h, 'Profile identity & role timeline', '1'),
              badge(h, { variant: 'secondary', label: 'Cited by Summary' }),
            ),
          text(h).children(Data.sampleHeader.summarySource.excerpt),
          h.div.class('grid gap-2 border-t border-line pt-3').children(
            ...Data.initialRoles.map((role) =>
              h.div
                .key(`ev-role-${role.id}`)
                .class('flex flex-wrap items-baseline justify-between gap-2')
                .children(
                  h.span.class('font-medium text-fg').children(`${role.title}, ${role.employer}`),
                  Typography.muted(h).class('tabular-nums').children(role.dates),
                ),
            ),
          ),
        ),
    );
  }

  const project = Sources.singleProjectFixture(req);
  const citedIndex = project.facts.findIndex((f) => f.factId === req.factId);
  const revealPastCap = citedIndex >= Sources.initialFactCap;
  const visibleFacts = revealPastCap
    ? project.facts
    : project.facts.slice(0, Sources.initialFactCap);
  const liveRoute = `/studio/bank/${req.projectId}?fact=${req.factId}#fact-${req.factId}`;

  return h.main.class('mx-auto grid min-w-0 max-w-xl gap-5 px-4 py-8').children(
    h.div
      .class('flex flex-wrap items-center justify-between gap-2')
      .children(
        backButton,
        Shared.metaPills(h, 'ev-bank-meta', ['Prototype fixture', `Live route: ${liveRoute}`]),
      ),
    h.header
      .class('grid gap-1')
      .children(
        Shared.screenTitle(h, project.projectTitle, '1'),
        Shared.metaPills(h, 'ev-role-header', [
          project.employer,
          project.dates,
          revealPastCap
            ? `Showing all ${project.facts.length} project facts (revealed past the ${Sources.initialFactCap}-fact cap)`
            : `${visibleFacts.length} of ${project.facts.length} project facts`,
        ]),
      ),
    h.section
      .attrs({ 'aria-label': 'Project facts' })
      .class('grid gap-3')
      .children(
        ...visibleFacts.map((fact, idx) => {
          const isCited = fact.factId === req.factId;
          return h.div
            .key(`ev-${fact.factId}`)
            .attrs({
              id: fact.factId,
              tabindex: '-1',
              'data-project-fact-row': String(idx + 1),
            })
            .class(
              isCited
                ? 'grid gap-2 rounded-surface border border-fg bg-surface p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg'
                : 'grid gap-2 rounded-surface border border-line bg-bg p-3',
            )
            .onMount(Focus.focusTargetMount({ active: isCited, seq: isCited ? 1 : 0 }))
            .children(
              h.div
                .class('flex flex-wrap items-center justify-between gap-2')
                .children(
                  h.div
                    .class('flex flex-wrap items-baseline gap-2')
                    .children(
                      h.span
                        .class('font-medium text-fg tabular-nums')
                        .children(`Fact ${fact.factNumber} (row ${idx + 1})`),
                      Typography.muted(h).children(project.projectTitle),
                    ),
                  isCited && badge(h, { variant: 'secondary', label: 'Cited fact' }),
                ),
              text(h).children(fact.text),
            );
        }),
      ),
  );
}
