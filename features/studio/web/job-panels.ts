import * as Studio from '@features/studio/gate';
import * as Evidence from '@features/studio/model/job-evidence';
import * as Screen from '@features/studio/model/job-screen';
import * as Work from '@features/studio/web/jobs';
import * as SlopSans from '@features/studio/web/slop-sans';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { heading as designHeading } from '@repo/design-system/ui/web/heading';
import * as List from '@repo/design-system/ui/web/list';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Grounding from '@repo/jobs/contract/interview-prep-grounding';
import type * as Jobs from '@repo/jobs/contract/jobs';
import * as Alerts from '@repo/jobs/contract/prompt-guard';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import type * as Query from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import type { View } from 'effect/ui';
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

function cappedList<T>(
  h: Html.H<Msg>,
  label: string,
  items: ReadonlyArray<T>,
  render: (rows: ReadonlyArray<T>) => View.Content<Msg>,
) {
  return h.div.class('flex flex-col gap-2').children(
    render(items.slice(0, 8)),
    items.length > 8 &&
      collapsible(h, {
        key: label,
        view: ({ root, trigger, content, open }) =>
          root().children(
            content().children(render(items.slice(8))),
            trigger()
              .class('min-h-11 text-accent-text underline underline-offset-4')
              .children(open ? `Show fewer ${label}` : `Show more ${label}`),
          ),
      }),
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
    ? h.div.class('flex flex-col gap-1.5 pl-3').children(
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
  const skills = fit.skills ?? [];
  const strengths = Evidence.citedStrengths(fit, bank.facts);
  return h.div.class('flex flex-col gap-3').children(
    (points.length > 0 || skills.length > 0) &&
      collapsible(h, {
        key: 'fit-checks',
        view: ({ root, trigger, content }) =>
          root().children(
            trigger()
              .class('min-h-11 text-accent-text underline underline-offset-4')
              .children('Fit checks'),
            content().children(
              List.list(h)
                .attr('aria-label', 'Fit checks')
                .children(
                  points.map((point, index) =>
                    List.listItem(h)
                      .key(`point-${index}`)
                      .children(
                        h.div
                          .class('flex flex-wrap gap-x-3 gap-y-1')
                          .children(
                            bodyText(h).children(point.text),
                            Typography.muted(h).children(`${point.kind}, ${point.status}`),
                          ),
                      ),
                  ),
                  skills.map((skill, index) =>
                    List.listItem(h)
                      .key(`skill-${index}`)
                      .children(
                        h.div
                          .class('flex flex-wrap gap-x-3 gap-y-1')
                          .children(
                            bodyText(h).children(skill.name),
                            Typography.muted(h).children(`skill, ${skill.status}`),
                          ),
                      ),
                  ),
                ),
            ),
          ),
      }),
    Array.isReadonlyArrayNonEmpty(strengths) &&
      h.div.class('flex flex-col gap-2').children(
        Typography.h3(h).children('Strengths'),
        cappedList(h, 'strengths', strengths, (rows) =>
          h.div
            .attrs({ role: 'list', 'aria-label': 'Strengths' })
            .class('flex flex-col gap-3')
            .children(
              rows.map((strength, i) =>
                h.div
                  .key(String(i))
                  .attr('role', 'listitem')
                  .class('flex flex-col gap-1.5')
                  .children(
                    bodyText(h).children(strength.text),
                    strength.cited.map((fact) =>
                      h.div
                        .key(fact.id)
                        .class('flex flex-col gap-0.5 pl-3')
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
      ),
    Array.isReadonlyArrayNonEmpty(fit.gaps) &&
      h.div.children(
        Typography.h3(h).children('Gaps'),
        cappedList(h, 'gaps', fit.gaps, (rows) => simpleList(h, rows, 'Gaps')),
      ),
  );
}

function rateLabel(fit: Jobs.Fit | null, stopped: boolean) {
  if (stopped) {
    return 'Recheck hard stops';
  }
  if (!fit) {
    return 'Rate this job';
  }
  return fit.depth === 'quick' ? 'Run deep analysis' : 'Rate again';
}

function fitFailureMessage(job: Jobs.Job, fit: Jobs.Fit) {
  if (fit.state !== 'failed') {
    return '';
  }
  if (fit.problem === '') {
    return 'The studio could not rate this job.';
  }
  const refused = fit.problem === 'refused' && Alerts.hasJobAlerts(job, fit);
  return `The studio could not rate this job. ${refused ? 'The cleaned posting text contains no usable duties.' : Evidence.fitProblemText(fit.problem)}`;
}

function fitRatingBody(
  h: Html.H<Msg>,
  { job, fit }: Detail,
  bank: Evidence.BankEvidenceInput,
  connected: boolean | null,
  { stops, stopped, rated, summary, checkNote, stale }: ReturnType<typeof Evidence.fitStatusLines>,
) {
  const failure = fit ? fitFailureMessage(job, fit) : '';
  return [
    fit?.state === 'rating' &&
      !fit.summary &&
      fit.strengths.length === 0 &&
      h.div
        .key('fit-rating-skeleton')
        .attrs({ role: 'group', 'aria-label': 'Rating job', 'aria-busy': 'true' })
        .class('flex flex-col gap-3')
        .children(
          skeleton(h, { height: 8, width: '40%' }),
          skeleton(h, { height: 14 }),
          skeleton(h, { height: 24 }),
        ),
    stopped && Work.hardStops(h, stops),
    rated &&
      h.div
        .class('flex flex-wrap gap-2 font-semibold')
        .children(summary.map((item, index) => item && h.span.key(String(index)).children(item))),
    fit?.summary && bodyText(h).children(fit.summary),
    checkNote && Typography.muted(h).children(checkNote),
    stale && Typography.muted(h).children('Your knowledge bank changed after this rating.'),
    failure && Alert.alert(h, { variant: 'destructive', description: failure }),
    !fit && bodyText(h).children('This job has no rating yet'),
    connected === false && !stopped && bodyText(h).children("The studio's model is not connected."),
    fit && !stopped && fitEvidence(h, fit, bank),
  ];
}

export function fitPanel(
  h: Html.H<Msg>,
  detail: Detail,
  bank: Evidence.BankEvidenceInput,
  connected: boolean | null,
  busy: boolean,
  status = '',
) {
  const { job, fit } = detail;
  const lines = Evidence.fitStatusLines(fit, bank);
  const rating = fit?.state === 'rating';
  const reserve = (rating || lines.rated) && !lines.stopped;
  return h.section.class(reserve ? `${panel} min-h-160` : `${panel} min-h-52`).children(
    heading(h, 'Fit'),
    (connected !== false || lines.stopped) &&
      button(h, {
        variant: 'secondary',
        label: rateLabel(fit, lines.stopped),
        onPress: act(actions.Rate({ id: job.id })),
        disabled:
          busy || Boolean(rating) || (connected === false && !lines.stopped) || !job.posting.trim(),
        className: 'self-start',
      }),
    Work.liveStatus(h, rating ? 'Rating this job…' : status, true),
    ...fitRatingBody(h, detail, bank, connected, lines),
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
      h.div.attr('data-outward-copy', 'true').children(bodyText(h).children(item.answer)),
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
      h.div.class('flex flex-wrap items-center gap-2').children(
        SlopSans.SlopSansToggle(h, { props: {} }),
        button(h, {
          variant: 'secondary',
          label: 'Copy note',
          onPress: Message.CopyNoteRequested({ note: prep.hiringManagerNote }),
        }),
      ),
    ),
    h.div
      .attr('data-outward-copy', 'true')
      .class('whitespace-pre-wrap')
      .children(bodyText(h).children(prep.hiringManagerNote)),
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
  const suffix = hasContent ? ' The previous notes stay below until ready.' : '';
  let failureText = '';
  if (prep?.state === 'failed') {
    failureText = 'Could not prepare interview notes.';
    if (flagged && prep.problem === 'refused') {
      failureText += ' Suspicious instructions found.';
    } else if (prep.problem !== '') {
      failureText += ` ${Evidence.fitProblemText(prep.problem)}`;
    }
  }
  return [
    connected === false &&
      Typography.muted(h).children(
        'Interview prep needs the studio model, which is not connected.',
      ),
    !hasEvidence &&
      Typography.muted(h).children(
        'Add facts or learning lessons to your knowledge bank first so interview answers stay grounded.',
      ),
    stalled &&
      Alert.alert(h, {
        variant: 'destructive',
        description: `Previous interview prep run stalled after 5 minutes. Regenerate to try again.${suffix}`,
      }),
    writing && Work.liveStatus(h, `Preparing interview notes…${suffix}`),
    failureText !== '' && Alert.alert(h, { variant: 'destructive', description: failureText }),
    flagged &&
      !prep &&
      Typography.muted(h).children(
        'Suspicious instructions found. Interview prep uses cleaned posting text and bank facts.',
      ),
  ];
}

function questionsToAskCard(
  h: Html.H<Msg>,
  prep: NonNullable<Detail['interviewPrep']>,
  grounding: Evidence.PrepGrounding,
) {
  const items = (prep.questionsToAsk ?? []).filter(
    (item) =>
      PromptRules.isCleanFitText(item.question, grounding.avoidTerms) &&
      PromptRules.isCleanFitText(item.why, grounding.avoidTerms),
  );
  if (items.length === 0) {
    return null;
  }
  return h.div.class('flex flex-col gap-2').children(
    Typography.h3(h).children('Questions to ask'),
    h.div
      .attrs({ role: 'list', 'aria-label': 'Questions to ask' })
      .class('flex flex-col gap-3')
      .children(
        items.map((item, index) =>
          h.div
            .key(`ask-${index}`)
            .attr('role', 'listitem')
            .attr('data-outward-copy', 'true')
            .class('flex flex-col gap-1')
            .children(
              bodyText(h).children(item.question),
              item.why && Typography.muted(h).children(item.why),
            ),
        ),
      ),
  );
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
    prep.questions.length > 0 &&
      cappedList(h, 'interview questions', prep.questions, (rows) =>
        h.div.class('flex flex-col gap-3').children(
          rows.map((item, index) =>
            h.div
              .key(`question-${index}`)
              .class('flex flex-col gap-1.5')
              .children(
                Typography.h3(h).children(item.question),
                prepQuestionBody(h, item, grounding),
              ),
          ),
        ),
      ),
    questionsToAskCard(h, prep, grounding),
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
  status = '',
) {
  const flagged = Alerts.hasJobAlerts(job, fit ?? undefined);
  const hasEvidence = Evidence.bankHasEvidence(bank);
  const stalled = Evidence.isPrepStalled(prep, now);
  const writing = prep?.state === 'writing' && !stalled;
  const hasContent =
    prep !== null &&
    (prep.roleProblems.length > 0 ||
      prep.questions.length > 0 ||
      (prep.questionsToAsk?.length ?? 0) > 0 ||
      prep.hiringManagerNote !== '');
  const showAction = (connected === true || (connected === null && prep !== null)) && hasEvidence;
  const grounding = Evidence.prepGroundingOf(job, fit, bank);
  return h.section.class(`${panel} min-h-44`).children(
    heading(h, 'Interview prep'),
    ...prepStatus(h, prep, { connected, hasEvidence, hasContent, stalled, writing, flagged }),
    !writing && Work.liveStatus(h, status),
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
