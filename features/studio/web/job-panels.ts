import * as Studio from '@features/studio/gate';
import * as Evidence from '@features/studio/model/job-evidence';
import * as Screen from '@features/studio/model/job-screen';
import * as Work from '@features/studio/web/jobs';
import { button } from '@repo/design-system/ui/web/button';
import { heading as designHeading } from '@repo/design-system/ui/web/heading';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Grounding from '@repo/jobs/contract/interview-prep-grounding';
import type * as Jobs from '@repo/jobs/contract/jobs';
import * as Alerts from '@repo/jobs/contract/prompt-guard';
import type * as Query from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import type { Html } from 'effect/ui/html';

const { Message, actions } = Screen;
type Msg = typeof Message.Type;
type Detail = typeof Query.jobDetail.Type;
type Action = typeof actions.Type;
const act = (action: Action) => Message.Action({ action });
const panel = 'flex flex-col gap-3 border-t border-line pt-5';
const heading = (h: Html.H<Msg>, title: string) => designHeading(h, 2).children(title);

function simpleList(h: Html.H<Msg>, items: ReadonlyArray<string>, label?: string) {
  return h.div
    .attrs({ role: 'list', 'aria-label': label })
    .class('flex flex-col gap-1 pl-5')
    .children(
      items.map((item, i) =>
        h.div.key(String(i)).attr('role', 'listitem').children(bodyText(h).children(item)),
      ),
    );
}

function citedFacts(
  h: Html.H<Msg>,
  factIds: ReadonlyArray<string>,
  evidenceMap: ReadonlyMap<string, Evidence.CitedEvidence>,
) {
  const cited = factIds.flatMap((id) => {
    const item = evidenceMap.get(id);
    return item ? [item] : [];
  });
  return Array.isReadonlyArrayNonEmpty(cited)
    ? h.div.class('flex flex-col gap-1.5 border-s-2 border-line ps-3').children(
        cited.map((item) =>
          h.div
            .key(item.id)
            .class('flex flex-col gap-0.5')
            .children(
              Typography.muted(h).children(
                item.kind === 'learning' ? `Learning: ${item.text}` : item.text,
              ),
              h.a
                .attr('href', Studio.studioPaths.project(item.projectId))
                .class(Work.linkStyle)
                .children(item.kind === 'learning' ? 'Open lesson in bank' : 'Open fact in bank'),
            ),
        ),
      )
    : undefined;
}

function fitEvidence(h: Html.H<Msg>, fit: Jobs.Fit, bank: Evidence.BankEvidenceInput) {
  const points = FitChecks.pointsOf(fit);
  const strengths = Evidence.citedStrengths(fit, bank.facts);
  return h.div.class('flex flex-col gap-3').children(
    Array.isReadonlyArrayNonEmpty(points) &&
      h.details.children(
        h.summary.class('min-h-11 cursor-pointer py-3').children('Fit checks'),
        simpleList(
          h,
          points.map((point) => `${point.text} · ${point.kind}, ${point.status}`),
        ),
      ),
    Array.isReadonlyArrayNonEmpty(strengths) &&
      h.div.class('flex flex-col gap-2').children(
        Typography.h3(h).children('Strengths'),
        h.div
          .attrs({ role: 'list', 'aria-label': 'Strengths' })
          .class('flex flex-col gap-3')
          .children(
            strengths.map((strength, i) =>
              h.div
                .key(String(i))
                .attr('role', 'listitem')
                .class('flex flex-col gap-1.5')
                .children(
                  bodyText(h).children(strength.text),
                  strength.cited.map((fact) =>
                    h.div
                      .key(fact.id)
                      .class('flex flex-col gap-0.5 border-s-2 border-line ps-3')
                      .children(
                        Typography.muted(h).children(fact.text.trim()),
                        h.a
                          .attr('href', Studio.studioPaths.project(fact.projectId))
                          .class(Work.linkStyle)
                          .children('Open fact in bank'),
                      ),
                  ),
                ),
            ),
          ),
      ),
    Array.isReadonlyArrayNonEmpty(fit.gaps) && simpleList(h, fit.gaps, 'Gaps'),
  );
}

function rateLabel(fit: Jobs.Fit | null, stopped: boolean) {
  if (stopped) {
    return 'Check again';
  }
  if (!fit) {
    return 'Rate this job';
  }
  return fit.depth === 'quick' ? 'Run deep analysis' : 'Rate again';
}

function rateButton(
  h: Html.H<Msg>,
  job: Jobs.Job,
  fit: Jobs.Fit | null,
  stopped: boolean,
  busy: boolean,
  connected: boolean | null,
) {
  const rating = fit?.state === 'rating';
  return button(h, {
    variant: 'secondary',
    label: rateLabel(fit, stopped),
    onPress: act(actions.Rate({ id: job.id })),
    disabled: busy || rating || (connected === false && !stopped) || !job.posting.trim(),
    className: 'self-start',
  });
}

function fitFailureMessage(job: Jobs.Job, fit: Jobs.Fit) {
  if (fit.state !== 'failed') {
    return '';
  }
  if (fit.problem === '') {
    return 'The studio could not rate this job.';
  }
  const refused = fit.problem === 'refused' && Alerts.hasJobAlerts(job, fit);
  const reason = refused
    ? 'This posting left no usable duties after stripping prompt-injection instructions, so the studio refused to rate it.'
    : Evidence.fitProblemText(fit.problem);
  return `The studio could not rate this job. ${reason}`;
}

function fitStatusLines(fit: Jobs.Fit | null, bank: Evidence.BankEvidenceInput) {
  const stops = fit?.stops ?? [];
  const stopped = Array.isReadonlyArrayNonEmpty(stops);
  const rated = fit?.state === 'rated' && !stopped;
  const hasFacts = bank.facts.some((fact) => fact.text.trim() !== '');
  const summary = rated
    ? [fit.recommendation, `${fit.score}/10`, fit.grade && `Grade ${fit.grade}`]
        .filter(Boolean)
        .join(' · ')
    : '';
  return {
    stops,
    stopped,
    rated,
    summary,
    quick: rated && fit.depth === 'quick',
    stale: rated && hasFacts && fit.bankVersion !== Evidence.bankVersionForFit(bank),
  };
}

export function fitPanel(
  h: Html.H<Msg>,
  { job, fit }: Detail,
  bank: Evidence.BankEvidenceInput,
  connected: boolean | null,
  busy: boolean,
) {
  const { stops, stopped, rated, summary, quick, stale } = fitStatusLines(fit, bank);
  const failure = fit ? fitFailureMessage(job, fit) : '';
  return h.section
    .class(`${panel} min-h-52`)
    .children(
      heading(h, 'Fit'),
      stopped && Work.hardStops(h, stops),
      rated && h.div.class('font-semibold').children(bodyText(h).children(summary)),
      fit?.summary && bodyText(h).children(fit.summary),
      quick &&
        Typography.muted(h).children(
          'Quick career triage — run deep analysis for qualifications, strengths, and gaps.',
        ),
      stale && Typography.muted(h).children('Your knowledge bank changed after this rating.'),
      failure && bodyText(h).children(failure),
      !fit && bodyText(h).children('This job has no rating yet'),
      connected === false &&
        !stopped &&
        bodyText(h).children("The studio's model is not connected."),
      fit && !stopped && fitEvidence(h, fit, bank),
      Work.liveStatus(h, fit?.state === 'rating' ? 'Rating this job…' : ''),
      (connected !== false || stopped) && rateButton(h, job, fit, stopped, busy, connected),
    );
}

function unsupportedMessage(state: 'removed' | 'changed', kind: 'answer' | 'note'): string {
  return state === 'removed'
    ? `Cited bank evidence was removed. Regenerate interview prep to refresh this ${kind}.`
    : `Cited bank evidence changed. Regenerate interview prep to refresh this ${kind}.`;
}

function prepQuestionBody(
  h: Html.H<Msg>,
  item: {
    readonly answer: string;
    readonly factIds: ReadonlyArray<string>;
    readonly basis?: string | null;
    readonly gap?: string | null;
  },
  grounding: Evidence.PrepGrounding,
) {
  if (!item.answer) {
    return Typography.muted(h).children(
      `Bank gap: ${item.gap || 'No matching fact recorded yet.'}`,
    );
  }
  const support = Evidence.supportStateOf(item.answer, item.factIds, item.basis ?? '', grounding);
  if (support !== 'supported') {
    return Typography.muted(h).children(unsupportedMessage(support, 'answer'));
  }
  return h.div
    .class('flex flex-col gap-2')
    .children(
      bodyText(h).children(item.answer),
      citedFacts(h, item.factIds, grounding.evidenceMap),
    );
}

function hiringManagerCard(
  h: Html.H<Msg>,
  prep: NonNullable<Detail['interviewPrep']>,
  grounding: Evidence.PrepGrounding,
  copiedNote: string,
) {
  if (!prep.hiringManagerNote) {
    return null;
  }
  const support = Evidence.supportStateOf(
    prep.hiringManagerNote,
    prep.hiringManagerFactIds,
    Grounding.hiringManagerBasisFromVersion(prep.bankVersion),
    grounding,
  );
  if (support !== 'supported') {
    return h.div
      .class('flex flex-col gap-1')
      .children(
        Typography.h3(h).children('Hiring manager note'),
        Typography.muted(h).children(unsupportedMessage(support, 'note')),
      );
  }
  return h.div.class('flex flex-col gap-2').children(
    h.div.class('flex flex-wrap items-center justify-between gap-2').children(
      Typography.h3(h).children('Hiring manager note'),
      button(h, {
        variant: 'secondary',
        label: 'Copy note',
        onPress: Message.CopyNoteRequested({ note: prep.hiringManagerNote }),
      }),
    ),
    h.div.class('whitespace-pre-wrap').children(bodyText(h).children(prep.hiringManagerNote)),
    Work.liveStatus(h, copiedNote),
    citedFacts(h, prep.hiringManagerFactIds, grounding.evidenceMap),
  );
}

function prepStatus(
  h: Html.H<Msg>,
  prep: Detail['interviewPrep'],
  opts: {
    readonly connected: boolean | null;
    readonly hasEvidence: boolean;
    readonly hasContent: boolean;
    readonly stalled: boolean;
    readonly writing: boolean;
    readonly flagged: boolean;
  },
) {
  const { connected, hasEvidence, hasContent, stalled, writing, flagged } = opts;
  const checking = connected === null && prep === null;
  const suffix = hasContent ? ' The previous notes stay below until ready.' : '';
  let failureText = '';
  if (prep?.state === 'failed') {
    failureText =
      prep.problem === ''
        ? 'The studio could not write interview prep.'
        : `Could not prepare interview notes. ${Evidence.failedPrepMessage(flagged, prep.problem)}`;
  }
  return [
    connected === false &&
      Typography.muted(h).children(
        'Interview prep needs the studio model, which is not connected.',
      ),
    checking &&
      h.div
        .attrs({ role: 'status', 'aria-label': 'Checking model connection' })
        .children(skeleton(h, { height: 10, width: '50%' })),
    !hasEvidence &&
      Typography.muted(h).children(
        'Add facts or learning lessons to your knowledge bank first so interview answers stay grounded.',
      ),
    stalled &&
      h.div
        .attr('role', 'alert')
        .children(
          bodyText(h).children(
            `Previous interview prep run stalled after 5 minutes. Regenerate to try again.${suffix}`,
          ),
        ),
    Work.liveStatus(h, writing ? `Preparing interview notes…${suffix}` : ''),
    failureText !== '' && h.div.attr('role', 'alert').children(bodyText(h).children(failureText)),
    flagged &&
      !prep &&
      Typography.muted(h).children(
        'Auto-prep is disabled for flagged listings. Choose “Prepare around alert” to draft prep from scrubbed listing text and bank facts only.',
      ),
  ];
}

function prepContent(
  h: Html.H<Msg>,
  prep: NonNullable<Detail['interviewPrep']>,
  grounding: Evidence.PrepGrounding,
  copiedNote: string,
) {
  const groundedProblems = prep.roleProblems.filter((item) =>
    Evidence.isRoleProblemSupported(item, grounding),
  );
  const droppedProblems = prep.roleProblems.length > groundedProblems.length;
  return h.div.class('flex flex-col gap-3').children(
    droppedProblems &&
      Typography.muted(h).children(
        'Posting changed. Regenerate interview prep to refresh role problems.',
      ),
    groundedProblems.map((item, index) =>
      h.div
        .key(`problem-${index}`)
        .children(Typography.h3(h).children(item.problem), bodyText(h).children(item.evidence)),
    ),
    prep.questions.map((item, index) =>
      h.div
        .key(`question-${index}`)
        .class('flex flex-col gap-1.5')
        .children(Typography.h3(h).children(item.question), prepQuestionBody(h, item, grounding)),
    ),
    hiringManagerCard(h, prep, grounding, copiedNote),
  );
}

export function prepPanel(
  h: Html.H<Msg>,
  { job, fit, interviewPrep: prep }: Detail,
  bank: Evidence.BankEvidenceInput,
  connected: boolean | null,
  now: number,
  copiedNote: string,
  busy: boolean,
) {
  const flagged = Alerts.hasJobAlerts(job, fit ?? undefined);
  const hasEvidence = Evidence.bankHasEvidence(bank);
  const stalled = Evidence.isPrepStalled(prep, now);
  const writing = prep?.state === 'writing' && !stalled;
  const hasContent =
    prep !== null &&
    (prep.roleProblems.length > 0 || prep.questions.length > 0 || prep.hiringManagerNote !== '');
  const showAction = (connected === true || (connected === null && prep !== null)) && hasEvidence;
  const grounding = Evidence.prepGroundingOf(job, fit, bank);
  return h.section.class(`${panel} min-h-44`).children(
    heading(h, 'Interview prep'),
    ...prepStatus(h, prep, { connected, hasEvidence, hasContent, stalled, writing, flagged }),
    showAction &&
      button(h, {
        variant: 'secondary',
        label: writing ? 'Preparing…' : Evidence.prepButtonLabel(flagged, prep !== null),
        className: 'self-start',
        disabled: busy || !job.posting.trim() || writing,
        onPress: act(actions.Prep({ id: job.id, allowFlagged: flagged })),
      }),
    hasContent && prepContent(h, prep, grounding, copiedNote),
  );
}
