import { bankVersionOf } from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { noChecks } from '@repo/jobs/contract/fit-checks';
import { checkModelJob, rateJobJob, rateNewJobsJob } from '@repo/jobs/contract/fit-jobs';
import { preferenceListsOf } from '@repo/jobs/contract/preferences';
import type { FitProblem } from '@repo/jobs/contract/problems';
import { scrubListingWithAlerts, unboundedJobFitAlerts } from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import { resolveRequestedFit } from '@repo/jobs/jobs/fit-ownership';
import type { RateRequest } from '@repo/jobs/jobs/fit-ownership';
import { claimAutoRating, isAllInjectionPosting, writeFitStatus } from '@repo/jobs/jobs/job-alerts';
import {
  abandonAutoFit,
  askDeepFit,
  commitFitResult,
  runQuickFit,
} from '@repo/jobs/jobs/rate-outcome';
import type { FitOutcome } from '@repo/jobs/jobs/rate-outcome';
import {
  escalatableFoundJobs,
  findFit,
  organizationsWithJobs,
  ratingsSince,
  storedChecks,
  unratedFoundJobs,
} from '@repo/jobs/repo/fits';
import { findJob, findPreferences } from '@repo/jobs/repo/jobs';
import type { FitRow, JobRow } from '@repo/jobs/repo/schema';
import { bankPromptOf } from '@repo/jobs/service/fit';
import { hardStopsOf } from '@repo/jobs/service/hard-stops';
import { DecisionModel } from '@repo/model/service/decision-model';
import { Model } from '@repo/model/service/model';
import { Database } from '@repo/sync/service/database';
import { defineJob, defineSchedule } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/** The most jobs that one pull rates by itself. */
export const ratedPerPull = 25;
/**
 * The most automatic deep ratings an organization runs in 24 hours. Quick
 * Laya screens and hard-stop rejections do not consume this cap.
 */
export const ratedPerDay = 100;
const day = 24 * 60 * 60 * 1000;
/** How many ratings of a pull run at once. Few, so the cache of the first serves the rest. */
const ratingsAtOnce = 2;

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
    depth: 'deep',
    confidence: 0,
    bankVersion: '',
    requestedAt: at,
    ratedAt: null,
  };
}

/** The summary of a rating that a hard stop ended. The stops say why. */
export const stoppedSummary = 'A hard stop rules this job out, so no model rated it.';

function deepProblemOf(
  job: JobRow,
  modelConnected: boolean,
  factCount: number,
): Exclude<FitProblem, ''> | undefined {
  if (job.posting.trim() === '') {
    return 'no-posting';
  }
  if (!modelConnected) {
    return 'not-connected';
  }
  if (factCount === 0) {
    return 'empty-bank';
  }
  return undefined;
}

/**
 * Rates one job against the bank and the preferences. Hard stops and
 * all-injection refusals run first before either quick Laya triage or deep
 * model analysis. Failed automatic escalations restore any prior valid quick
 * fit rather than overwriting it with a failure state.
 */
function rateOne(
  organizationId: string,
  jobId: string,
  asked: boolean,
  key: string,
  request?: RateRequest,
) {
  return Effect.gen(function* () {
    const db = yield* Database;
    const model = yield* Model;
    const decision = yield* DecisionModel;
    const job = yield* findJob(db, organizationId, jobId);
    if (!job) {
      return;
    }
    const priorFit = yield* findFit(db, organizationId, jobId);
    const wasQuick = priorFit?.state === 'rated' && priorFit.depth === 'quick';
    const ownership = yield* resolveRequestedFit(db, organizationId, jobId, key, asked, request);
    if (!ownership.active) {
      return;
    }
    let { expectedRequestedAt } = ownership;
    const mode = asked ? 'deep' : request?.mode;
    const allowQuickUpgrade = mode === 'deep';
    yield* writeFitStatus(organizationId, model.connected, `${key}:status`);
    const bank = yield* bankRecordsOf(db, organizationId);
    const bankVersion = bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies);
    const preferences = preferenceListsOf(yield* findPreferences(db, organizationId));
    const preAlerts = unboundedJobFitAlerts(job);
    const expectedListing = { title: job.title, company: job.company, posting: job.posting };
    const scrubbedJob = { ...job, ...scrubListingWithAlerts(job, preAlerts) };
    const finish = (outcome: FitOutcome, alerts: ReadonlyArray<PromptAlert> = []) =>
      commitFitResult({
        organizationId,
        jobId,
        key: `${key}:end`,
        asked,
        outcome,
        stoppedSummary,
        makeBlankFit: blankFit,
        alerts,
        expectedListing,
        expectedRequestedAt,
        allowQuickUpgrade,
      });

    if (isAllInjectionPosting(job)) {
      yield* finish({ state: 'failed', problem: 'refused' });
      return;
    }
    const stops = hardStopsOf(scrubbedJob, preferences);
    if (stops.length > 0) {
      yield* finish({ state: 'stopped', stops, bankVersion });
      return;
    }

    if (mode === 'quick' && !asked && decision.connected) {
      yield* runQuickFit({
        organizationId,
        jobId,
        key,
        rawJob: job,
        scrubbedJob,
        preAlerts,
        expectedListing,
        expectedRequestedAt,
        bank,
        bankVersion,
        preferences,
        stoppedSummary,
        makeBlankFit: blankFit,
        at: yield* now,
      });
      return;
    }

    const prompt = bankPromptOf(bank, preferences);
    const problem = deepProblemOf(job, model.connected, prompt.factIdOf.size);
    if (problem) {
      yield* asked
        ? finish({ state: 'failed', problem })
        : abandonAutoFit({ organizationId, jobId, key, expectedListing, expectedRequestedAt });
      return;
    }
    if (expectedRequestedAt === undefined) {
      const claim = yield* claimAutoRating(
        organizationId,
        jobId,
        key,
        asked,
        expectedListing,
        blankFit,
        allowQuickUpgrade,
      );
      if (!claim.claimed) {
        return;
      }
      expectedRequestedAt = claim.requestedAt;
    }
    const { outcome, modelAlerts } = yield* askDeepFit({
      bank,
      bankVersion,
      prompt,
      rawJob: job,
      scrubbedJob,
      preAlerts,
      at: yield* now,
    });
    if (outcome.state === 'failed' && !asked && wasQuick) {
      yield* abandonAutoFit({ organizationId, jobId, key, expectedListing, expectedRequestedAt });
      return;
    }
    yield* finish(outcome, modelAlerts);
  });
}

/** Rates one job: the owner asked for it, or the owner added the job by hand. */
export const rateJobs = defineJob(rateJobJob, ({ jobId, asked, requestedAt, mode }, context) =>
  context.organizationId === null
    ? Effect.void
    : rateOne(context.organizationId, jobId, asked, `jobs/fit:${context.jobId}`, {
        requestedAt: requestedAt ?? undefined,
        createdAt: context.createdAt,
        outboxJobId: context.jobId,
        mode: mode ?? undefined,
      }),
);

/**
 * Rates newly found jobs: quick Laya screens run first without consuming the
 * daily LLM cap, then qualifying `'Apply'` candidates escalate to deep analysis
 * within `ratedPerPull` and `ratedPerDay`.
 */
export const rateNewJobs = defineJob(rateNewJobsJob, ({ since }, context) =>
  Effect.gen(function* () {
    const { organizationId } = context;
    if (organizationId === null) {
      return;
    }
    const db = yield* Database;
    const model = yield* Model;
    const decision = yield* DecisionModel;
    yield* writeFitStatus(organizationId, model.connected, `jobs/fit:${context.jobId}:status`);
    const bank = yield* bankRecordsOf(db, organizationId);
    const offline = !model.connected || !bank.facts.some((fact) => fact.text.trim() !== '');
    const lately = yield* ratingsSince(db, organizationId, new Date((yield* now).getTime() - day));
    const room = offline ? ratedPerPull : Math.min(ratedPerPull, ratedPerDay - lately);
    const sinceDate = new Date(since);

    if (decision.connected) {
      const quickIds = yield* unratedFoundJobs(db, organizationId, sinceDate, ratedPerPull);
      yield* Effect.forEach(
        quickIds,
        (id) =>
          rateOne(organizationId, id, false, `jobs/fit:${context.jobId}:quick:${id}`, {
            mode: 'quick',
          }),
        { concurrency: ratingsAtOnce, discard: true },
      );
      if (offline || room <= 0) {
        return;
      }
      const escalateIds = yield* escalatableFoundJobs(db, organizationId, sinceDate, room);
      const seen = new Set(escalateIds);
      const remaining = room - escalateIds.length;
      const fallbackIds =
        remaining > 0
          ? (yield* unratedFoundJobs(db, organizationId, sinceDate, room))
              .filter((id) => !seen.has(id))
              .slice(0, remaining)
          : [];
      yield* Effect.forEach(
        [...escalateIds, ...fallbackIds],
        (id) =>
          rateOne(organizationId, id, false, `jobs/fit:${context.jobId}:deep:${id}`, {
            mode: 'deep',
          }),
        { concurrency: ratingsAtOnce, discard: true },
      );
      return;
    }

    if (room <= 0) {
      return;
    }
    const ids = yield* unratedFoundJobs(
      db,
      organizationId,
      sinceDate,
      room,
      offline ? isAllInjectionPosting : undefined,
    );
    yield* Effect.forEach(
      ids,
      (id) => rateOne(organizationId, id, false, `jobs/fit:${context.jobId}:${id}`),
      { concurrency: ratingsAtOnce, discard: true },
    );
    if (!offline && ids.length < room) {
      const seen = new Set(ids);
      const escalateIds = (yield* escalatableFoundJobs(db, organizationId, sinceDate, room))
        .filter((id) => !seen.has(id))
        .slice(0, room - ids.length);
      yield* Effect.forEach(
        escalateIds,
        (id) =>
          rateOne(organizationId, id, false, `jobs/fit:${context.jobId}:deep:${id}`, {
            mode: 'deep',
          }),
        { concurrency: ratingsAtOnce, discard: true },
      );
    }
  }),
);

/** Writes whether the model is connected, for each organization that holds a job. */
export const checkModel = defineJob(checkModelJob, (_payload, context) =>
  Effect.gen(function* () {
    const model = yield* Model;
    for (const organizationId of yield* organizationsWithJobs(yield* Database)) {
      yield* writeFitStatus(organizationId, model.connected, `${context.jobId}:${organizationId}`);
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
