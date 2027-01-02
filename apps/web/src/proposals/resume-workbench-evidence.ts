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

const initialFactCap = 8;
const galleryPath = '/gallery/proposal-resume-workbench';

export type EvidenceRequest =
  | {
      readonly kind: 'profile';
      readonly lineId: string;
      readonly frameKey: string;
      readonly returnTarget: string;
      readonly frameState: string;
    }
  | {
      readonly kind: 'bank';
      readonly projectId: string;
      readonly factId: string;
      readonly lineId: string;
      readonly frameKey: string;
      readonly returnTarget: string;
      readonly frameState: string;
    };

export function activeEvidenceRequest(): EvidenceRequest | null {
  if (globalThis.location === undefined) {
    return null;
  }
  const params = new URLSearchParams(globalThis.location.search);
  const evidence = params.get('evidence');
  const lineId = params.get('line') ?? '';
  const frameKey = params.get('frame') ?? '';
  const returnTarget = params.get('return') ?? '';
  const frameState = params.get('state') ?? '';
  if (evidence === 'profile') {
    return { kind: 'profile', lineId, frameKey, returnTarget, frameState };
  }
  if (evidence === 'bank') {
    return {
      kind: 'bank',
      projectId: params.get('project') ?? '',
      factId: params.get('fact') ?? '',
      lineId,
      frameKey,
      returnTarget,
      frameState,
    };
  }
  return null;
}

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
    parsed.pathname === galleryPath &&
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

function buildGalleryReturnHref(req: EvidenceRequest): string {
  const params = new URLSearchParams();
  if (req.frameKey !== '') {
    params.set('returnFrame', req.frameKey);
  }
  if (req.returnTarget !== '') {
    params.set('returnTarget', req.returnTarget);
  }
  if (req.lineId !== '') {
    params.set('returnLine', req.lineId);
  }
  if (req.frameState !== '') {
    params.set('returnState', req.frameState);
  }
  const qs = params.toString();
  return qs === '' ? galleryPath : `${galleryPath}?${qs}`;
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

type ProjectFactRow = {
  readonly factId: string;
  readonly factNumber: number;
  readonly text: string;
};

const tabcEarlierProjectFacts: ReadonlyArray<ProjectFactRow> = [
  {
    factId: 'fact-1',
    factNumber: 1,
    text: 'Ingested daily Texas Comptroller mixed-beverage gross-receipts CSV dumps with deterministic schema checks.',
  },
  {
    factId: 'fact-2',
    factNumber: 2,
    text: 'Normalized TABC active, pending, and suspended liquor license statuses into one SQLite schema.',
  },
  {
    factId: 'fact-3',
    factNumber: 3,
    text: 'Built prefix and trigram FTS5 tokenizers over trade names, taxpayer names, and street addresses.',
  },
  {
    factId: 'fact-4',
    factNumber: 4,
    text: 'Partitioned liquor, wine, and beer tax receipts per venue obligation month for 24-month trend sparklines.',
  },
  {
    factId: 'fact-5',
    factNumber: 5,
    text: 'Cached county and ZIP facets in memory-mapped SQLite views so filter counts update alongside search results.',
  },
  {
    factId: 'fact-6',
    factNumber: 6,
    text: 'Linked TABC permit holders to Comptroller taxpayer numbers across county boundary and suite-number variations.',
  },
  {
    factId: 'fact-7',
    factNumber: 7,
    text: 'Recorded per-release ingestion checksums so monthly Comptroller restatements diff cleanly before promotion.',
  },
  {
    factId: 'fact-9',
    factNumber: 9,
    text: 'Exposed read-only venue detail endpoints returning 24 months of itemized beverage receipts in one round trip.',
  },
  {
    factId: 'fact-10',
    factNumber: 10,
    text: 'Added zero-downtime SQLite snapshot swaps on Cloudflare R2 + Worker edge caches after each monthly filing drop.',
  },
  {
    factId: 'fact-12',
    factNumber: 12,
    text: 'Verified sub-80ms p95 FTS5 query latency across cold and warm venue searches in automated benchmarks.',
  },
  {
    factId: 'fact-13',
    factNumber: 13,
    text: 'Surfaced new-permit issue dates and obligation start dates on venue cards for beverage rep territory planning.',
  },
];

function singleProjectFixture(req: { readonly projectId: string; readonly factId: string }): {
  readonly employer: string;
  readonly dates: string;
  readonly projectTitle: string;
  readonly facts: ReadonlyArray<ProjectFactRow>;
} {
  for (const role of Data.initialRoles) {
    for (const b of role.bullets) {
      if (b.projectId === req.projectId || b.factId === req.factId) {
        const primary = { factId: b.factId, factNumber: b.factNumber, text: b.factText };
        const facts =
          b.projectId === 'tabc-market-intelligence'
            ? [...tabcEarlierProjectFacts, primary]
            : [primary];
        return { employer: role.employer, dates: role.dates, projectTitle: b.projectTitle, facts };
      }
    }
    for (const f of role.unusedFacts) {
      if (f.projectId === req.projectId || f.id === req.factId) {
        return {
          employer: role.employer,
          dates: role.dates,
          projectTitle: f.projectTitle,
          facts: [{ factId: f.id, factNumber: f.factNumber, text: f.text }],
        };
      }
    }
  }
  const fallbackRole = Data.initialRoles[0];
  return {
    employer: fallbackRole?.employer ?? 'Bar Savvy',
    dates: fallbackRole?.dates ?? 'Aug 2023 – Present',
    projectTitle: 'TABC market intelligence engine',
    facts: [
      ...tabcEarlierProjectFacts,
      {
        factId: 'fact-14',
        factNumber: 14,
        text:
          fallbackRole?.bullets[0]?.factText ??
          'Bar Savvy indexes 26,400+ Texas TABC permits and monthly mixed-beverage receipts with SQLite FTS5 search under 80ms.',
      },
    ],
  };
}

export function renderFixtureEvidence<Msg>(h: Html.H<Msg>, req: EvidenceRequest) {
  const backButton = button(h, {
    variant: 'outline',
    element: h.a.attrs({ href: buildGalleryReturnHref(req) }),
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

  const project = singleProjectFixture(req);
  const citedIndex = project.facts.findIndex((f) => f.factId === req.factId);
  const revealPastCap = citedIndex >= initialFactCap;
  const visibleFacts = revealPastCap ? project.facts : project.facts.slice(0, initialFactCap);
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
            ? `Showing all ${project.facts.length} project facts (revealed past the ${initialFactCap}-fact cap)`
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
