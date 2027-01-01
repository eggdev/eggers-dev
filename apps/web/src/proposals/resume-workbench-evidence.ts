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

export type EvidenceRequest =
  | { readonly kind: 'profile'; readonly lineId: string }
  | {
      readonly kind: 'bank';
      readonly projectId: string;
      readonly factId: string;
      readonly lineId: string;
    };

export function activeEvidenceRequest(): EvidenceRequest | null {
  if (globalThis.location === undefined) {
    return null;
  }
  const params = new URLSearchParams(globalThis.location.search);
  const evidence = params.get('evidence');
  const lineId = params.get('line') ?? '';
  if (evidence === 'profile') {
    return { kind: 'profile', lineId };
  }
  if (evidence === 'bank') {
    return {
      kind: 'bank',
      projectId: params.get('project') ?? '',
      factId: params.get('fact') ?? '',
      lineId,
    };
  }
  return null;
}

function handleEvidenceBackClick(event: MouseEvent): void {
  if ((globalThis.history?.length ?? 0) > 1) {
    event.preventDefault();
    globalThis.history.back();
  }
}

const historyBackMount = Mount.make(
  'ResumeWorkbenchEvidenceBack',
  { args: Schema.Struct({}) },
  (node: unknown, _initial, changes) =>
    Effect.gen(function* () {
      if (!(node instanceof HTMLElement)) {
        return Component.noop;
      }
      node.addEventListener('click', handleEvidenceBackClick);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => node.removeEventListener('click', handleEvidenceBackClick)),
      );
      yield* Stream.runDrain(changes);
      return Component.noop;
    }).pipe(Effect.scoped),
);

type FixtureFactItem = {
  readonly factId: string;
  readonly factNumber: number;
  readonly projectId: string;
  readonly projectTitle: string;
  readonly text: string;
};

function factsForRole(role: Data.SampleRole): ReadonlyArray<FixtureFactItem> {
  const real: FixtureFactItem[] = [
    ...role.bullets.map((b) => ({
      factId: b.factId,
      factNumber: b.factNumber,
      projectId: b.projectId,
      projectTitle: b.projectTitle,
      text: b.factText,
    })),
    ...role.unusedFacts.map((f) => ({
      factId: f.id,
      factNumber: f.factNumber,
      projectId: f.projectId,
      projectTitle: f.projectTitle,
      text: f.text,
    })),
  ];
  return real.toSorted((a, b) => a.factNumber - b.factNumber);
}

export function renderFixtureEvidence<Msg>(h: Html.H<Msg>, req: EvidenceRequest) {
  const backButton = button(h, {
    variant: 'outline',
    element: h.a.attrs({ href: '/gallery/proposal-resume-workbench' }),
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
              Typography.h2(h).children('Profile identity & role timeline'),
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

  const matchedRole =
    Data.initialRoles.find(
      (r) =>
        r.bullets.some((b) => b.projectId === req.projectId || b.factId === req.factId) ||
        r.unusedFacts.some((f) => f.projectId === req.projectId || f.id === req.factId),
    ) ?? Data.initialRoles[0];
  const roleFacts = matchedRole ? factsForRole(matchedRole) : [];
  const citedFact = roleFacts.find((f) => f.factId === req.factId) ?? roleFacts[0];
  const projectTitle = citedFact?.projectTitle ?? req.projectId;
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
        Typography.h2(h).children(projectTitle),
        matchedRole &&
          Shared.metaPills(h, 'ev-role-header', [
            matchedRole.employer,
            matchedRole.dates,
            'All facts revealed past the 8-fact cap',
          ]),
      ),
    h.section
      .attrs({ 'aria-label': 'Project facts' })
      .class('grid gap-3')
      .children(
        ...roleFacts.map((fact) => {
          const isCited = fact.factId === req.factId;
          return h.div
            .key(`ev-${fact.factId}`)
            .attrs({ id: fact.factId, tabindex: '-1' })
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
                        .children(`Fact ${fact.factNumber}`),
                      Typography.muted(h).children(fact.projectTitle),
                    ),
                  isCited && badge(h, { variant: 'secondary', label: 'Cited fact' }),
                ),
              text(h).children(fact.text),
            );
        }),
      ),
  );
}
