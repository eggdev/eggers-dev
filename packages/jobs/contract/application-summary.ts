import * as Applications from '@repo/jobs/contract/applications';
import type { HowApplied, Stage } from '@repo/jobs/contract/applications';
import type { Job } from '@repo/jobs/contract/jobs';

/*
 * The numbers of the owner's applications, from the jobs on this device: how
 * many jobs sit at each stage, how often an application got an answer, by
 * how the owner applied, and how soon the owner applied after a posting went
 * up. The studio's Applications screen shows them.
 */

const day = 24 * 60 * 60 * 1000;

/** How many applications make enough rows to read patterns from. */
export const reviewAfter = 60;

/** Whether a job ever reached a stage: in its history, at its stage now, or applied by its time. */
export function reached(job: Job, stage: Stage): boolean {
  if (job.stage === stage || (job.history ?? []).some((step) => step.stage === stage)) {
    return true;
  }
  return stage === 'Applied' && Boolean(job.appliedAt);
}

/** Whether the owner applied for a job: it reached Applied or Interviewing. */
export function applied(job: Job): boolean {
  return reached(job, 'Applied') || reached(job, 'Interviewing') || reached(job, 'Offer');
}

/** Whether the follow-up of a job is due at `now`: it is still at Applied, and its date passed. */
export function followUpDue(job: Job, now: number): boolean {
  return (
    job.stage === 'Applied' && Boolean(job.followUpAt) && Date.parse(job.followUpAt ?? '') <= now
  );
}

/** The middle value of a list, or undefined for an empty one. */
export function median(values: ReadonlyArray<number>): number | undefined {
  if (values.length === 0) {
    return undefined;
  }
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** Applications and the ones that reached Interviewing. */
export type Responses = { readonly applied: number; readonly responded: number };

export type ApplicationSummary = {
  readonly byStage: Readonly<globalThis.Record<Stage, number>>;
  readonly total: Responses;
  /** By how the owner applied, with '' for applications where it is not set. */
  readonly byWay: ReadonlyArray<{ readonly way: HowApplied | ''; readonly responses: Responses }>;
  /** The median days from a posting going up to the application, over `timed` applications. */
  readonly daysToApply: number | undefined;
  readonly timed: number;
};

function responsesOf(jobs: ReadonlyArray<Job>): Responses {
  return {
    applied: jobs.length,
    responded: jobs.filter((job) => reached(job, 'Interviewing') || reached(job, 'Offer')).length,
  };
}

/**
 * The summary of the applications. An application with a posting time and
 * an application time counts toward the days to apply; a typed job has no
 * posting time.
 */
export function summaryOf(jobs: ReadonlyArray<Job>): ApplicationSummary {
  const byStage: globalThis.Record<Stage, number> = {
    Found: 0,
    Saved: 0,
    Applied: 0,
    Interviewing: 0,
    Offer: 0,
    Closed: 0,
  };
  for (const job of jobs) {
    byStage[job.stage] += 1;
  }
  const sent = jobs.filter(applied);
  const ways = [...Applications.howApplied, ''] as const;
  const days = sent.flatMap((job) => {
    const posted = Date.parse(job.postedAt ?? '');
    const at = Date.parse(job.appliedAt ?? '');
    return Number.isNaN(posted) || Number.isNaN(at) ? [] : [Math.max(0, (at - posted) / day)];
  });
  return {
    byStage,
    total: responsesOf(sent),
    byWay: ways
      .map((way) => ({
        way,
        responses: responsesOf(sent.filter((job) => (job.appliedVia ?? '') === way)),
      }))
      .filter((row) => row.way !== '' || row.responses.applied > 0),
    daysToApply: median(days),
    timed: days.length,
  };
}

/** A share as a whole percent, such as "25%", or "–" with nothing to divide. */
export function rateLabel({ applied: sent, responded }: Responses): string {
  return sent === 0 ? '–' : `${Math.round((responded / sent) * 100)}%`;
}
