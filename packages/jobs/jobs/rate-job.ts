import { findTechnologies } from '@repo/bank/contract/technologies';
import { bankVersionOf } from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { checkModelJob, fitStatusId, rateJobJob, rateNewJobsJob } from '@repo/jobs/contract/jobs';
import { noPreferences } from '@repo/jobs/contract/preferences';
import type { FitProblem } from '@repo/jobs/contract/problems';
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
  unratedPulledJobs,
} from '@repo/jobs/repo/fits';
import { findJob, findPreferences } from '@repo/jobs/repo/jobs';
import type { FitRow } from '@repo/jobs/repo/schema';
import {
  bankPromptOf,
  checkedFit,
  decodeFitAnswer,
  fitAnswerSchema,
  fitInstructions,
  postingPromptOf,
} from '@repo/jobs/service/fit';
import type { CheckedFit } from '@repo/jobs/service/fit';
import {
  fullMatchOf,
  postingTextsOf,
  technologyMatchOf,
} from '@repo/jobs/service/fit-technologies';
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
/** The room the model has for its thinking and its answer. */
const answerTokens = 8000;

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
    bankVersion: '',
    requestedAt: at,
    ratedAt: null,
  };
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
  | { readonly state: 'rated'; readonly fit: CheckedFit; readonly bankVersion: string };

/**
 * Writes the state of one rating. A job that the owner deleted meanwhile
 * gets no rating. A failed rating keeps the result of the last one, which
 * the screen does not show while the rating has failed.
 */
function writeFit(organizationId: string, jobId: string, key: string, outcome: Outcome) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      if (!(yield* findJob(tx, organizationId, jobId))) {
        return [];
      }
      const at = yield* now;
      const base =
        (yield* findFit(tx, organizationId, jobId)) ?? blankFit(organizationId, jobId, at);
      const row: FitRow =
        outcome.state === 'rated'
          ? {
              ...base,
              ...outcome.fit,
              strengths: outcome.fit.strengths,
              gaps: [...outcome.fit.gaps],
              technologies: outcome.fit.technologies,
              state: 'rated',
              problem: '',
              bankVersion: outcome.bankVersion,
              ratedAt: at,
            }
          : {
              ...base,
              state: outcome.state,
              problem: outcome.state === 'failed' ? outcome.problem : '',
            };
      const change = fitChange(yield* saveFit(tx, row));
      const job = yield* findJob(tx, organizationId, jobId);
      const resume =
        outcome.state === 'rated' && job?.stage === 'Saved'
          ? yield* queueResume(tx, organizationId, jobId, `${key}:resume`, true)
          : [];
      return [change, ...resume];
    }),
  );
}

/**
 * Rates one job against the bank and the preferences. The catalog matcher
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
    const preferences = (yield* findPreferences(db, organizationId)) ?? noPreferences;
    const prompt = bankPromptOf(bank, preferences);
    let problem: Exclude<FitProblem, ''> | undefined;
    if (!model.connected) {
      problem = 'not-connected';
    } else if (prompt.factIdOf.size === 0) {
      problem = 'empty-bank';
    } else if (job.posting.trim() === '') {
      problem = 'no-posting';
    }
    if (problem) {
      if (asked) {
        yield* writeFit(organizationId, jobId, `${key}:end`, { state: 'failed', problem });
      }
      return;
    }
    if (!asked) {
      yield* writeFit(organizationId, jobId, `${key}:start`, { state: 'rating' });
    }
    const texts = postingTextsOf(job);
    const technologies = technologyMatchOf(findTechnologies(texts), bank);
    const answer = yield* model
      .ask({
        instructions: fitInstructions,
        context: prompt.context,
        question: postingPromptOf(job, technologies),
        schema: fitAnswerSchema,
        decode: decodeFitAnswer,
        maxTokens: answerTokens,
        effort: 'medium',
      })
      .pipe(Effect.result);
    const outcome: Outcome =
      answer._tag === 'Failure'
        ? { state: 'failed', problem: answer.failure.problem }
        : {
            state: 'rated',
            fit: checkedFit(
              answer.success.output,
              prompt,
              job.posting,
              fullMatchOf(technologies, answer.success.output.technologies ?? [], texts, bank),
            ),
            bankVersion: bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies),
          };
    yield* writeFit(organizationId, jobId, `${key}:end`, outcome);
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
    if (!model.connected || !bank.facts.some((fact) => fact.text.trim() !== '')) {
      return;
    }
    const lately = yield* ratingsSince(db, organizationId, new Date((yield* now).getTime() - day));
    const room = Math.min(ratedPerPull, ratedPerDay - lately);
    if (room <= 0) {
      return;
    }
    const ids = yield* unratedPulledJobs(db, organizationId, new Date(since), room);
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
