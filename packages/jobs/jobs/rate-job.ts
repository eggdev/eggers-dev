import { findTechnologies } from '@repo/bank/contract/technologies';
import { bankVersionOf } from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { noChecks } from '@repo/jobs/contract/fit-checks';
import { checkModelJob, rateJobJob, rateNewJobsJob } from '@repo/jobs/contract/fit-jobs';
import type { FitStop } from '@repo/jobs/contract/hard-stops';
import { fitStatusId } from '@repo/jobs/contract/jobs';
import { preferenceListsOf } from '@repo/jobs/contract/preferences';
import { fitProblemOf } from '@repo/jobs/contract/problems';
import type { FitProblem } from '@repo/jobs/contract/problems';
import {
  allAvoidTermsOf,
  scrubListingWithAlerts,
  unboundedJobFitAlerts,
} from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import {
  commitJobAlerts,
  isAllInjectionPosting,
  matchesListingRevision,
  syncJobAlerts,
} from '@repo/jobs/jobs/job-alerts';
import type { ListingSnapshot } from '@repo/jobs/jobs/job-alerts';
import { queueResume } from '@repo/jobs/jobs/write-resume';
import {
  findFit,
  findFitStatus,
  fitChange,
  fitStatusChange,
  organizationsWithJobs,
  ratingsSince,
  saveFit,
  saveFitStatus,
  storedChecks,
  unratedFoundJobs,
} from '@repo/jobs/repo/fits';
import { findJob, findPreferences } from '@repo/jobs/repo/jobs';
import type { FitRow } from '@repo/jobs/repo/schema';
import { bankPromptOf, checkedFit, fitInstructions, postingPromptOf } from '@repo/jobs/service/fit';
import type { CheckedFit } from '@repo/jobs/service/fit';
import { decodeFitAnswer, fitAnswerSchema } from '@repo/jobs/service/fit-answer';
import {
  fullMatchOf,
  postingTextsOf,
  technologyMatchOf,
} from '@repo/jobs/service/fit-technologies';
import { hardStopsOf } from '@repo/jobs/service/hard-stops';
import { studioGapsOf } from '@repo/jobs/service/level';
import { sanitizeCheckedFit, verifiedModelAlerts } from '@repo/jobs/service/prompt-guard';
import { postingSectionsOf } from '@repo/jobs/service/qualifications';
import { Model } from '@repo/model/service/model';
import { Database } from '@repo/sync/service/database';
import { defineJob, defineSchedule } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Clock, Effect } from 'effect';

/** The most jobs that one pull rates by itself. */
export const ratedPerPull = 25;
/**
 * The most ratings in 24 hours, past which a pull rates nothing by itself.
 * A pull runs each hour, so this keeps the model's cost and its gateway's
 * rate limit of 120 requests in 10 minutes in reach. The owner may still ask
 * for a rating.
 */
export const ratedPerDay = 100;
const day = 24 * 60 * 60 * 1000;
/** How many ratings of a pull run at once. Few, so the cache of the first serves the rest. */
const ratingsAtOnce = 2;
/**
 * The room the model has for its thinking and its answer. A rating thinks
 * for 6,000 to 8,000 tokens on a small bank, so a large bank has room too.
 */
const answerTokens = 32_000;

const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis)));

/** A fit rating with no result yet, as a new rating of a job starts it. */
export function blankFit(organizationId: string, id: string, at: Date): FitRow {
  return {
    id,
    organizationId,
    state: 'rating',
    problem: '',
    score: 0,
    recommendation: '',
    summary: '',
    strengths: [],
    gaps: [],
    technologies: [],
    ...storedChecks(noChecks),
    bankVersion: '',
    requestedAt: at,
    ratedAt: null,
  };
}

/** The summary of a rating that a hard stop ended. The stops say why. */
export const stoppedSummary = 'A hard stop rules this job out, so no model rated it.';

/** The studio's level check as one line of the prompt. */
function levelLineOf(studio: ReturnType<typeof studioGapsOf>): string {
  if (studio.level === 'match') {
    return "the posting's level matches the bank's roles.";
  }
  const gap = studio.gaps.find((item) => item.type === 'experience');
  return gap ? gap.text : 'the posting or the bank names no level to compare.';
}

/** Writes whether the model is connected, when the stored status says otherwise. */
function writeStatus(organizationId: string, connected: boolean, key: string) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* findFitStatus(tx, organizationId);
      if (current?.connected === connected) {
        return [];
      }
      const row = { id: fitStatusId, organizationId, connected, checkedAt: yield* now };
      return [fitStatusChange(yield* saveFitStatus(tx, row))];
    }),
  );
}

type Outcome =
  | { readonly state: 'rating' }
  | { readonly state: 'failed'; readonly problem: Exclude<FitProblem, ''> }
  | { readonly state: 'rated'; readonly fit: CheckedFit; readonly bankVersion: string }
  | {
      readonly state: 'stopped';
      readonly stops: ReadonlyArray<FitStop>;
      readonly bankVersion: string;
    };

/**
 * The row of a finished rating. A rating that a hard stop ended is Skip,
 * with the score 1 so every list sorts it last, the stops as its reason and
 * nothing else: no model read the job.
 */
function finishedRow(
  base: FitRow,
  outcome: Extract<Outcome, { state: 'rated' | 'stopped' }>,
  at: Date,
): FitRow {
  const done = { state: 'rated', problem: '', bankVersion: outcome.bankVersion, ratedAt: at };
  if (outcome.state === 'stopped') {
    return {
      ...base,
      ...storedChecks(noChecks),
      ...done,
      score: 1,
      recommendation: 'Skip',
      summary: stoppedSummary,
      strengths: [],
      gaps: [],
      technologies: [],
      stops: outcome.stops,
    };
  }
  return { ...base, ...storedChecks(outcome.fit), ...done };
}

function writeFit(
  organizationId: string,
  jobId: string,
  key: string,
  outcome: Outcome,
  alerts: ReadonlyArray<PromptAlert> = [],
  expectedListing?: ListingSnapshot,
) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const currentJob = yield* findJob(tx, organizationId, jobId);
      if (!currentJob || !matchesListingRevision(currentJob, expectedListing)) {
        return [];
      }
      const { job: savedJob, changes: jobChanges } = yield* syncJobAlerts(
        tx,
        currentJob,
        alerts,
        expectedListing,
      );
      const at = yield* now;
      const base =
        (yield* findFit(tx, organizationId, jobId)) ?? blankFit(organizationId, jobId, at);
      const row: FitRow =
        outcome.state === 'rated' || outcome.state === 'stopped'
          ? finishedRow(base, outcome, at)
          : {
              ...base,
              state: outcome.state,
              problem: outcome.state === 'failed' ? outcome.problem : '',
            };
      const change = fitChange(yield* saveFit(tx, row));
      const resume =
        outcome.state === 'rated' &&
        savedJob.stage === 'Saved' &&
        savedJob.promptAlerts.length === 0
          ? yield* queueResume(tx, organizationId, jobId, `${key}:resume`, true)
          : [];
      return [...jobChanges, change, ...resume];
    }),
  );
}

/**
 * Rates one job against the bank and the preferences. The hard stops run
 * first, with no model: a job that fails one is Skip at once, with the
 * reason, and no model call runs, so it costs nothing and does not count
 * toward the daily cap. Then the catalog matcher
 * finds the technologies of the posting, and the prompt carries their match
 * with the owner's confirmed ones; the names the model adds count where the
 * posting holds them. Each rating makes the match again. When the model is not
 * connected, the bank holds no fact, or the job has no posting text, a rating
 * the owner asked for fails with that reason, and one the server started does
 * nothing. A failed model call becomes a failed rating with its reason, so
 * the outbox does not run the call again: the SDK has retried already. Each
 * commit is keyed by `key`, so a job that runs again commits each step once.
 */
function rateOne(organizationId: string, jobId: string, asked: boolean, key: string) {
  return Effect.gen(function* () {
    const db = yield* Database;
    const model = yield* Model;
    const job = yield* findJob(db, organizationId, jobId);
    if (!job) {
      return;
    }
    yield* writeStatus(organizationId, model.connected, `${key}:status`);
    const bank = yield* bankRecordsOf(db, organizationId);
    const bankVersion = bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies);
    const preferences = preferenceListsOf(yield* findPreferences(db, organizationId));
    const preAlerts = unboundedJobFitAlerts(job);
    const expectedListing = { title: job.title, company: job.company, posting: job.posting };
    const scrubbed = scrubListingWithAlerts(job, preAlerts);
    const scrubbedJob = {
      ...job,
      title: scrubbed.title,
      company: scrubbed.company,
      posting: scrubbed.posting,
    };
    if (job.posting.trim() !== '' && scrubbedJob.posting.trim() === '') {
      yield* writeFit(
        organizationId,
        jobId,
        `${key}:end`,
        { state: 'failed', problem: 'refused' },
        [],
        expectedListing,
      );
      return;
    }
    const stops = hardStopsOf(scrubbedJob, preferences);
    if (stops.length > 0) {
      yield* writeFit(
        organizationId,
        jobId,
        `${key}:end`,
        { state: 'stopped', stops, bankVersion },
        [],
        expectedListing,
      );
      return;
    }
    const prompt = bankPromptOf(bank, preferences);
    let problem: Exclude<FitProblem, ''> | undefined;
    if (job.posting.trim() === '') {
      problem = 'no-posting';
    } else if (!model.connected) {
      problem = 'not-connected';
    } else if (prompt.factIdOf.size === 0) {
      problem = 'empty-bank';
    }
    if (problem) {
      yield* asked
        ? writeFit(
            organizationId,
            jobId,
            `${key}:end`,
            { state: 'failed', problem },
            [],
            expectedListing,
          )
        : commitJobAlerts(organizationId, jobId, [], `${key}:alerts`, expectedListing);
      return;
    }
    if (!asked) {
      yield* writeFit(
        organizationId,
        jobId,
        `${key}:start`,
        { state: 'rating' },
        [],
        expectedListing,
      );
    }
    const texts = postingTextsOf(scrubbedJob);
    const technologies = technologyMatchOf(findTechnologies(texts), bank);
    const sections = postingSectionsOf(scrubbedJob.posting);
    const studio = studioGapsOf(scrubbedJob, bank.roles, yield* now);
    const answer = yield* model
      .ask({
        instructions: fitInstructions,
        context: prompt.context,
        question: postingPromptOf(scrubbedJob, {
          technologies,
          sections,
          level: levelLineOf(studio),
        }),
        schema: fitAnswerSchema,
        decode: decodeFitAnswer,
        maxTokens: answerTokens,
        effort: 'medium',
      })
      .pipe(Effect.result);
    const modelAlerts =
      answer._tag === 'Success'
        ? verifiedModelAlerts(answer.success.output.promptAlerts, scrubbedJob, job)
        : [];
    const avoidTerms = allAvoidTermsOf([...preAlerts, ...modelAlerts]);
    const outcome: Outcome =
      answer._tag === 'Failure'
        ? { state: 'failed', problem: fitProblemOf(answer.failure.problem) }
        : {
            state: 'rated',
            fit: sanitizeCheckedFit(
              checkedFit(
                answer.success.output,
                prompt,
                scrubbedJob.posting,
                fullMatchOf(technologies, answer.success.output.technologies ?? [], texts, bank),
                { sections, texts, level: studio.level, gaps: studio.gaps },
              ),
              avoidTerms,
            ),
            bankVersion,
          };
    yield* writeFit(organizationId, jobId, `${key}:end`, outcome, modelAlerts, expectedListing);
  });
}

/** Rates one job: the owner asked for it, or the owner added the job by hand. */
export const rateJobs = defineJob(rateJobJob, ({ jobId, asked }, context) =>
  context.organizationId === null
    ? Effect.void
    : rateOne(context.organizationId, jobId, asked, `jobs/fit:${context.jobId}`),
);

/**
 * Rates the newest jobs that a pull found, at most 25, two at a time, and
 * fewer when the ratings of the last 24 hours near 100. It does nothing when
 * the model is not connected or the bank holds no fact.
 */
export const rateNewJobs = defineJob(rateNewJobsJob, ({ since }, context) =>
  Effect.gen(function* () {
    const { organizationId } = context;
    if (organizationId === null) {
      return;
    }
    const db = yield* Database;
    const model = yield* Model;
    yield* writeStatus(organizationId, model.connected, `jobs/fit:${context.jobId}:status`);
    const bank = yield* bankRecordsOf(db, organizationId);
    const offline = !model.connected || !bank.facts.some((fact) => fact.text.trim() !== '');
    const lately = yield* ratingsSince(db, organizationId, new Date((yield* now).getTime() - day));
    const room = offline ? ratedPerPull : Math.min(ratedPerPull, ratedPerDay - lately);
    if (room <= 0) {
      return;
    }
    const candidates = yield* unratedFoundJobs(db, organizationId, new Date(since), room);
    let ids = candidates;
    if (offline) {
      const rows = yield* Effect.all(candidates.map((id) => findJob(db, organizationId, id)));
      ids = rows.flatMap((row) => (row && isAllInjectionPosting(row) ? [row.id] : []));
    }
    yield* Effect.forEach(
      ids,
      (id) => rateOne(organizationId, id, false, `jobs/fit:${context.jobId}:${id}`),
      { concurrency: ratingsAtOnce, discard: true },
    );
  }),
);

/** Writes whether the model is connected, for each organization that holds a job. */
export const checkModel = defineJob(checkModelJob, (_payload, context) =>
  Effect.gen(function* () {
    const model = yield* Model;
    for (const organizationId of yield* organizationsWithJobs(yield* Database)) {
      yield* writeStatus(organizationId, model.connected, `${context.jobId}:${organizationId}`);
    }
  }),
);

/**
 * The check of the model, every minute. A server that starts with a
 * new key, or without one, says so within a minute.
 */
export const checkModelOften = defineSchedule('jobs/check-model', {
  every: '1 minute',
  job: checkModel,
  payload: {},
});
