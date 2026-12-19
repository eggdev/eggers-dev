import {
  CheckPills,
  CompanyNotes,
  Qualifications,
  StoppedFit,
  TypedGaps,
} from '@features/studio/components/fit-checks-parts';
import { FitContext } from '@features/studio/components/fit-context-parts';
import { timeLabel } from '@features/studio/components/job-parts';
import { isStrongFresh, stopped } from '@features/studio/components/jobs-list';
import { SectionTitle } from '@features/studio/components/parts';
import { SkillEvidence } from '@features/studio/components/skill-evidence-parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useBudgetUsedUp } from '@features/studio/components/studio-source';
import { PostingTechnologies } from '@features/studio/components/technology-chips';
import { studioPaths } from '@features/studio/gate';
import { factRecord } from '@repo/bank/contract/bank';
import { useBankVersion } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { companyNotesOf } from '@repo/jobs/contract/company-rules';
import { rateJob } from '@repo/jobs/contract/fit-jobs';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import type { FitProblem } from '@repo/jobs/contract/problems';
import { hasJobAlerts } from '@repo/jobs/contract/prompt-guard';
import { useFit, useJobs, useModelConnected } from '@repo/jobs/ui/use-jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { usePendingCommand, useRecords } from '@repo/sync/ui/sync-provider';
import type { ReactNode } from 'react';
import { View } from 'react-native';

/*
 * The fit rating panel on the job screen: score, recommendation, summary, checks,
 * qualifications, strengths with cited facts, typed gaps, application rules,
 * hard-stop disqualifications, and rating error/empty states.
 */

/** Why a rating did not run or did not finish, in plain words. */
const fitProblemSentences: Record<Exclude<FitProblem, ''>, string> = {
  'not-connected': "The studio's model is not connected.",
  'empty-bank': 'Your knowledge bank holds no facts yet.',
  'no-posting': 'This job has no posting text.',
  refused: 'The model declined to rate this job.',
  'too-long': 'The rating ran too long to finish.',
  busy: 'The model is busy right now.',
  'no-answer': 'The model did not answer.',
  'key-refused': "The model refused the studio's key.",
  rejected: 'The model could not take this request.',
  unreadable: 'The model sent an answer the studio cannot read.',
};

/**
 * Why a rating or a resume failed, in plain words. A spent budget stores
 * `busy`, so a `busy` run says the budget is used up while it is.
 */
export const fitProblemText = (problem: Exclude<FitProblem, ''>, budgetUsedUp: string | null) =>
  (problem === 'busy' && budgetUsedUp) || fitProblemSentences[problem];

/** A plain box for the state of a rating: what is true, why, and what to do next. */
function FitBox({
  title,
  body,
  tone = 'muted',
  action,
}: {
  readonly title: string;
  readonly body?: string;
  readonly tone?: 'muted' | 'danger';
  readonly action?: ReactNode;
}) {
  return (
    <View
      role="status"
      aria-live="polite"
      className="gap-3 rounded-surface border border-line bg-surface-raised p-4"
    >
      <View className="gap-1">
        <Text variant="label" tone={tone === 'danger' ? 'danger' : 'default'}>
          {title}
        </Text>
        {body ? (
          <Text variant="caption" tone="muted" className="text-pretty">
            {body}
          </Text>
        ) : null}
      </View>
      {action ? <View className="flex-row">{action}</View> : null}
    </View>
  );
}

/** "Rate this job" or "Rate again". It waits for the server, and stays off while it waits. */
function RateButton({
  job,
  label,
  primary = false,
}: {
  readonly job: Job;
  readonly label: string;
  readonly primary?: boolean;
}) {
  const { run, pending, refused } = usePendingCommand(rateJob);
  return (
    <View className="gap-2">
      <Button
        variant={primary ? 'primary' : 'quiet'}
        size="small"
        className="self-start"
        disabled={pending}
        aria-busy={pending || undefined}
        onPress={() => run({ id: job.id })}
      >
        {pending ? 'Starting…' : label}
      </Button>
      {refused ? (
        <Text variant="caption" tone="danger" role="alert">
          {`The rating did not start. ${refused.reason}`}
        </Text>
      ) : null}
    </View>
  );
}

/** The score, the recommendation, the summary, the checks and when the studio rated the job. */
function FitSummary({
  fit,
  strong,
  action,
}: {
  readonly fit: Fit;
  readonly strong: boolean;
  readonly action?: ReactNode;
}) {
  return (
    <View className="gap-4 rounded-surface border border-line bg-surface-raised p-4">
      <View className="flex-row items-start gap-4">
        <View
          aria-label={`Score ${fit.score} of 10`}
          className="h-12 w-14 shrink-0 flex-row items-baseline justify-center rounded-control border border-line bg-surface pt-2"
        >
          <Text variant="title" className="tabular-nums">
            {String(fit.score)}
          </Text>
          <Text variant="caption" tone="subtle" className="tabular-nums">
            /10
          </Text>
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="label">{fit.recommendation}</Text>
          {fit.summary ? (
            <Text variant="caption" tone="muted" className="text-pretty">
              {fit.summary}
            </Text>
          ) : null}
          {fit.ratedAt ? (
            <Text variant="caption" tone="subtle">
              {`Rated ${timeLabel(fit.ratedAt)}.`}
            </Text>
          ) : null}
        </View>
      </View>
      <CheckPills fit={fit} strong={strong} />
      {action}
    </View>
  );
}

/**
 * The strengths, each with the facts behind it. A fact shows as the bank's
 * own sentence, read from the bank, never as text the model wrote. A strength
 * whose facts all left the bank since is not shown.
 */
function Strengths({ fit }: { readonly fit: Fit }) {
  const facts = new Map(useRecords(factRecord).map((fact) => [fact.id, fact]));
  const shown = fit.strengths.flatMap((strength) => {
    const cited = strength.factIds.flatMap((id) => {
      const fact = facts.get(id);
      return fact && fact.text.trim() ? [fact] : [];
    });
    return cited.length > 0 ? [{ text: strength.text, cited }] : [];
  });
  if (shown.length === 0) {
    return null;
  }
  return (
    <View className="gap-3">
      <SectionTitle>Strengths</SectionTitle>
      <View role="list" className="gap-4">
        {shown.map((strength) => (
          <View key={strength.text} role="listitem" className="gap-2">
            <Text variant="label" className="font-normal">
              {strength.text}
            </Text>
            {strength.cited.map((fact) => (
              <Text
                key={fact.id}
                variant="caption"
                tone="muted"
                className="border-l-2 border-line pl-3 text-pretty"
              >
                {fact.text.trim()}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * The technologies that the posting names, matched with the confirmed ones
 * of the bank, for a rating from before the skill evidence. A rating made
 * before the match existed has none, and shows nothing.
 */
function Technologies({ fit }: { readonly fit: Fit }) {
  const technologies = fit.technologies ?? [];
  if (technologies.length === 0 || (fit.skills ?? []).length > 0) {
    return null;
  }
  return (
    <View className="gap-3">
      <SectionTitle>Technologies</SectionTitle>
      <PostingTechnologies technologies={technologies} />
    </View>
  );
}

/** What a rating needs, and what the job and the bank give it. */
type FitInputs = {
  readonly job: Job;
  readonly fit: Fit | undefined;
  readonly connected: boolean;
  readonly factCount: number;
  readonly rated: boolean;
  readonly budgetUsedUp: string | null;
};

/** The box that says why a job cannot be rated now, or null when it can. */
function blockedState({ job, rated, connected, factCount }: FitInputs, bankLink: ReactNode) {
  if (!connected) {
    return (
      <FitBox
        title="The studio's model is not connected."
        body={
          rated
            ? 'This rating stays. A new rating can run once the model is connected.'
            : 'Ratings run once the model is connected.'
        }
      />
    );
  }
  if (factCount === 0) {
    return (
      <FitBox
        title="This job cannot be rated yet"
        body="A rating compares the posting with the facts in your knowledge bank, and the bank holds none yet."
        action={bankLink}
      />
    );
  }
  if (job.posting.trim() === '') {
    return (
      <FitBox
        title="This job cannot be rated yet"
        body={
          job.source === 'pull'
            ? 'The job board sent no text for this posting, and a rating needs it.'
            : 'A rating needs the text of the posting. Add it below.'
        }
      />
    );
  }
  return null;
}

/** The box of the state of a rating above its result: running, blocked, failed or none yet. */
function fitStateOf(inputs: FitInputs, bankLink: ReactNode): ReactNode {
  const { job, fit, rated } = inputs;
  // A hard stop needs no model and no fact, so nothing blocks it.
  if (fit?.state === 'rated' && stopped(fit)) {
    return undefined;
  }
  if (fit?.state === 'rating') {
    return (
      <FitBox
        title="Rating this job…"
        body={
          rated
            ? 'The last rating shows below until the new one is ready.'
            : 'The score, the strengths and the gaps show here in a moment.'
        }
      />
    );
  }
  const refused = fit?.state === 'failed' && fit.problem === 'refused' && hasJobAlerts(job, fit);
  const blocked = blockedState(inputs, bankLink);
  if (blocked !== null && !refused) {
    return blocked;
  }
  if (fit?.state === 'failed') {
    let body = fit.problem === '' ? undefined : fitProblemText(fit.problem, inputs.budgetUsedUp);
    if (refused) {
      body =
        'This posting left no usable duties after stripping prompt-injection instructions, so the studio refused to rate it.';
    }
    return (
      <FitBox
        title="The studio could not rate this job."
        body={body}
        tone="danger"
        action={blocked === null ? <RateButton job={job} label="Rate again" /> : undefined}
      />
    );
  }
  if (!fit) {
    return (
      <FitBox
        title="This job has no rating yet"
        body="The studio compares the posting with your knowledge bank and your preferences."
        action={<RateButton job={job} label="Rate this job" primary />}
      />
    );
  }
  return undefined;
}

/**
 * The fit rating of a job, in each of its states: rated, stopped by a hard
 * stop, rating, failed, not connected, an empty bank, no posting, stale and
 * not rated yet. A button shows only when a rating can run. The companies'
 * application rules follow in every state.
 */
export function FitPanel({ job }: { readonly job: Job }) {
  const fit = useFit(job.id);
  const connected = useModelConnected() !== false;
  const factCount = useRecords(factRecord).filter((fact) => fact.text.trim() !== '').length;
  const bankVersion = useBankVersion({ technologies: true });
  const { Link } = useStudioRouter();
  const jobs = useJobs();
  const now = useDisplayClock();
  const rated = fit !== undefined && fit.score > 0 && fit.state !== 'failed';
  const inputs = { job, fit, connected, factCount, rated, budgetUsedUp: useBudgetUsedUp() };
  const bankLink = (
    <Link href={studioPaths.bank}>
      <Button size="small">Open the bank</Button>
    </Link>
  );
  const canRate = blockedState(inputs, bankLink) === null;
  const quick = rated && fit.state === 'rated' && fit.depth === 'quick';
  const stale = rated && fit.state === 'rated' && fit.bankVersion !== bankVersion;
  const summaryAction =
    canRate && (quick || stale) ? (
      <View className="gap-2">
        <Text variant="caption" tone="muted" className="text-pretty">
          {quick
            ? 'Quick career triage — run deep analysis for qualifications, strengths, and gaps.'
            : 'Your knowledge bank changed after this rating.'}
        </Text>
        <RateButton job={job} label={quick ? 'Run deep analysis' : 'Rate again'} primary />
      </View>
    ) : undefined;
  const notes = companyNotesOf(job, jobs, now);
  return (
    <>
      {fitStateOf(inputs, bankLink)}
      {rated && stopped(fit) ? (
        <StoppedFit
          fit={fit}
          action={
            <View className="flex-row flex-wrap items-start gap-2">
              <Link href={studioPaths.watching}>
                <Button size="small">Change your hard stops</Button>
              </Link>
              <RateButton job={job} label="Check again" />
            </View>
          }
        />
      ) : null}
      {rated && !stopped(fit) ? (
        <>
          <FitSummary fit={fit} strong={isStrongFresh(job, fit, now)} action={summaryAction} />
          <FitContext fit={fit} />
          <Qualifications fit={fit} />
          <SkillEvidence fit={fit} />
          <Technologies fit={fit} />
          <Strengths fit={fit} />
          <TypedGaps fit={fit} />
        </>
      ) : null}
      <CompanyNotes notes={notes} />
    </>
  );
}
