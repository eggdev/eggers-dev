import * as Tree from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import type { FitDepth } from '@repo/jobs/contract/fit-checks';
import * as FitJobs from '@repo/jobs/contract/fit-jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import * as FitOwnership from '@repo/jobs/jobs/fit-ownership';
import type { RateRequest } from '@repo/jobs/jobs/fit-ownership';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import * as RateOutcome from '@repo/jobs/jobs/rate-outcome';
import type { FitOutcome } from '@repo/jobs/jobs/rate-outcome';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs from '@repo/jobs/repo/jobs';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import * as HardStops from '@repo/jobs/service/hard-stops';
import { DecisionModel } from '@repo/model/service/decision-model';
import * as ModelModule from '@repo/model/service/model';
import * as DatabaseModule from '@repo/sync/service/database';
import * as JobsModule from '@repo/sync/service/jobs';
import type { Job } from '@repo/sync/service/jobs';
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
    ...Fits.storedChecks(FitChecks.noChecks),
    depth: 'deep',
    confidence: 0,
    bankVersion: '',
    requestedAt: at,
    deepRequestedAt: null,
    ratedAt: null,
  };
}

/** The summary of a rating that a hard stop ended. The stops say why. */
export const stoppedSummary = 'A hard stop rules this job out, so no model rated it.';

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
    const db = yield* DatabaseModule.Database;
    const model = yield* ModelModule.Model;
    const decision = yield* DecisionModel;
    const job = yield* Jobs.findJob(db, organizationId, jobId);
    if (!job) {
      return;
    }
    const priorFit = yield* Fits.findFit(db, organizationId, jobId);
    const wasQuick = priorFit?.depth === 'quick' && priorFit.ratedAt !== null;
    const ownership = yield* FitOwnership.resolveRequestedFit(
      db,
      organizationId,
      jobId,
      key,
      asked,
      request,
    );
    if (!ownership.active) {
      return;
    }
    const { expectedRequestedAt } = ownership;
    const mode = asked ? 'deep' : request?.mode;
    const allowQuickUpgrade = mode === 'deep';
    yield* JobAlerts.writeFitStatus(organizationId, model.connected, `${key}:status`);
    const bank = yield* bankRecordsOf(db, organizationId);
    const bankVersion = Tree.bankVersionOf(
      bank.roles,
      bank.projects,
      bank.facts,
      bank.technologies,
    );
    const preferences = Preferences.preferenceListsOf(
      yield* Jobs.findPreferences(db, organizationId),
    );
    const preAlerts = PromptGuard.unboundedListingAlerts(job);
    const expectedListing = JobAlerts.listingSnapshotOf(job);
    const scrubbedJob = { ...job, ...PromptGuard.scrubListingWithAlerts(job, preAlerts) };
    const finish = (outcome: FitOutcome, alerts: ReadonlyArray<PromptAlert> = []) =>
      RateOutcome.commitFitResult({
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

    if (JobAlerts.isAllInjectionPosting(job)) {
      yield* finish({ state: 'failed', problem: 'refused' });
      return;
    }
    const stops = HardStops.hardStopsOf(scrubbedJob, preferences);
    if (stops.length > 0) {
      yield* finish({ state: 'stopped', stops, bankVersion });
      return;
    }

    const quickSavedHook = request?.onQuickSaved;
    const shared = {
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
    };

    if (mode === 'quick' && !asked && decision.connected) {
      yield* RateOutcome.runQuickFit({
        ...shared,
        ...(quickSavedHook ? { onQuickSaved: (tx) => quickSavedHook(tx, jobId, key) } : {}),
      });
      return;
    }

    yield* RateOutcome.runDeepFit({ ...shared, asked, allowQuickUpgrade, wasQuick });
  });
}

/** Rates one job: the owner asked for it, or the owner added the job by hand. */
export const rateJobs = JobsModule.defineJob(
  FitJobs.rateJobJob,
  ({ jobId, asked, requestedAt, mode }, context) =>
    context.organizationId === null
      ? Effect.void
      : rateOne(context.organizationId, jobId, asked, `jobs/fit:${context.jobId}`, {
          requestedAt: requestedAt ?? undefined,
          createdAt: context.createdAt,
          outboxJobId: context.jobId,
          mode: mode ?? undefined,
        }),
);

type RateTarget = {
  readonly id: string;
  readonly key: string;
  readonly mode?: FitDepth;
};

const enqueueSavedQuickUpgrade =
  (organizationId: string): NonNullable<RateRequest['onQuickSaved']> =>
  (tx, jobId, key) =>
    JobsModule.Outbox.pipe(
      Effect.flatMap((outbox) =>
        outbox.enqueue(
          tx,
          rateJobs,
          { jobId, asked: false, mode: 'deep' },
          { id: `jobs/rate:saved-quick:${organizationId}:${jobId}:${key}`, organizationId },
        ),
      ),
    );

const runBatch = (
  organizationId: string,
  targets: ReadonlyArray<RateTarget>,
  onQuickSaved?: RateRequest['onQuickSaved'],
) =>
  targets.length === 0
    ? Effect.void
    : Effect.forEach(
        targets,
        (target) =>
          rateOne(
            organizationId,
            target.id,
            false,
            target.key,
            target.mode
              ? { mode: target.mode, ...(onQuickSaved ? { onQuickSaved } : {}) }
              : undefined,
          ),
        { concurrency: ratingsAtOnce, discard: true },
      );

const targetsOf = (jobId: string, ids: ReadonlyArray<string>, mode?: FitDepth): RateTarget[] =>
  ids.map((id) => ({
    id,
    key: mode ? `jobs/fit:${jobId}:${mode}:${id}` : `jobs/fit:${jobId}:${id}`,
    ...(mode ? { mode } : {}),
  }));

const nextRateNewTarget: Job<{ readonly since: string }, never> = {
  name: FitJobs.rateNewJobsJob.name,
  encode: (payload) => payload,
  execute: () => Effect.void,
};

function enqueueQuickContinuation(
  db: Parameters<typeof Fits.findFit>[0],
  organizationId: string,
  jobId: string,
  since: string,
  checkedIds: ReadonlyArray<string>,
) {
  return Effect.gen(function* () {
    for (const id of checkedIds) {
      if (yield* Fits.findFit(db, organizationId, id)) {
        const outbox = yield* JobsModule.Outbox;
        yield* outbox.enqueue(
          db,
          nextRateNewTarget,
          { since },
          { id: `jobs/rate-new-more:${organizationId}:${jobId}`, organizationId },
        );
        return;
      }
    }
  });
}

/**
 * Rates newly found jobs: quick Laya screens run first without consuming the
 * daily LLM cap, then clean high-signal quick candidates escalate to deep
 * analysis within `ratedPerPull` and `ratedPerDay`.
 */
export const rateNewJobs = JobsModule.defineJob(FitJobs.rateNewJobsJob, ({ since }, context) =>
  Effect.gen(function* () {
    const { organizationId } = context;
    if (organizationId === null) {
      return;
    }
    const db = yield* DatabaseModule.Database;
    const model = yield* ModelModule.Model;
    const decision = yield* DecisionModel;
    yield* JobAlerts.writeFitStatus(
      organizationId,
      model.connected,
      `jobs/fit:${context.jobId}:status`,
    );
    const bank = yield* bankRecordsOf(db, organizationId);
    const offline = !model.connected || !bank.facts.some((fact) => fact.text.trim() !== '');
    const currentMillis = (yield* now).getTime();
    const lately = yield* Fits.ratingsSince(db, organizationId, new Date(currentMillis - day));
    const room = offline ? ratedPerPull : Math.max(0, Math.min(ratedPerPull, ratedPerDay - lately));
    const sinceDate = new Date(since);
    const staleBefore = new Date(currentMillis - JobAlerts.ratingStoppedAfter);
    const inFlight = yield* Fits.inFlightFoundJobs(db, organizationId, sinceDate);
    const ownDeepIds = yield* FitOwnership.ownedInFlight(
      organizationId,
      inFlight,
      (id) => `jobs/fit:${context.jobId}:deep:${id}`,
    );

    if (decision.connected) {
      const ownQuickIds = yield* FitOwnership.ownedInFlight(
        organizationId,
        inFlight.filter((row) => row.ratedAt === null),
        (id) => `jobs/fit:${context.jobId}:quick:${id}`,
      );
      const queried = yield* Fits.unratedFoundJobs(db, organizationId, sinceDate, ratedPerPull + 1);
      const freshQuickIds = queried.slice(0, ratedPerPull);
      const hasMoreQuick = queried.length > ratedPerPull;
      const quickIds = FitOwnership.uniqueOrderedIds(
        ownQuickIds,
        freshQuickIds,
        Math.max(ratedPerPull, ownQuickIds.length),
      );
      yield* runBatch(
        organizationId,
        targetsOf(context.jobId, quickIds, 'quick'),
        enqueueSavedQuickUpgrade(organizationId),
      );
      if (hasMoreQuick) {
        yield* enqueueQuickContinuation(db, organizationId, context.jobId, since, freshQuickIds);
      }
      if (offline || room <= 0) {
        yield* runBatch(organizationId, targetsOf(context.jobId, ownDeepIds, 'deep'));
        return;
      }
      const escalations = yield* Fits.escalatableFoundJobs(
        db,
        organizationId,
        sinceDate,
        room,
        staleBefore,
      );
      const escalateIds = escalations.filter((id) => !ownDeepIds.includes(id));
      const seen = new Set([...ownDeepIds, ...escalateIds]);
      const remaining = Math.max(0, room - escalateIds.length);
      const fallbackIds: string[] = [];
      for (const id of quickIds) {
        if (fallbackIds.length >= remaining) {
          break;
        }
        if (!seen.has(id) && !(yield* Fits.findFit(db, organizationId, id))) {
          fallbackIds.push(id);
        }
      }
      yield* runBatch(
        organizationId,
        targetsOf(context.jobId, [...ownDeepIds, ...escalateIds, ...fallbackIds], 'deep'),
      );
      return;
    }

    const ownLegacyIds = yield* FitOwnership.ownedInFlight(
      organizationId,
      inFlight,
      (id) => `jobs/fit:${context.jobId}:${id}`,
    );
    const resumeTargets = [
      ...targetsOf(context.jobId, ownLegacyIds),
      ...targetsOf(context.jobId, ownDeepIds, 'deep'),
    ];
    if (room <= 0) {
      yield* runBatch(organizationId, resumeTargets);
      return;
    }
    const freshIds = yield* Fits.unratedFoundJobs(
      db,
      organizationId,
      sinceDate,
      room,
      offline ? JobAlerts.isAllInjectionPosting : undefined,
    );
    const ids = freshIds.filter((id) => !ownLegacyIds.includes(id) && !ownDeepIds.includes(id));
    yield* runBatch(organizationId, [...resumeTargets, ...targetsOf(context.jobId, ids)]);
    if (!offline && ids.length < room) {
      const seen = new Set([...ownLegacyIds, ...ownDeepIds, ...ids]);
      const escalations = yield* Fits.escalatableFoundJobs(
        db,
        organizationId,
        sinceDate,
        room,
        staleBefore,
      );
      const escalateIds = escalations.filter((id) => !seen.has(id)).slice(0, room - ids.length);
      yield* runBatch(organizationId, targetsOf(context.jobId, escalateIds, 'deep'));
    }
  }),
);

/** Writes whether the model is connected, for each organization that holds a job. */
export const checkModel = JobsModule.defineJob(FitJobs.checkModelJob, (_payload, context) =>
  Effect.gen(function* () {
    const model = yield* ModelModule.Model;
    for (const organizationId of yield* Fits.organizationsWithJobs(
      yield* DatabaseModule.Database,
    )) {
      yield* JobAlerts.writeFitStatus(
        organizationId,
        model.connected,
        `${context.jobId}:${organizationId}`,
      );
    }
  }),
);

/**
 * Checks the model connection hourly.
 */
export const checkModelOften = JobsModule.defineSchedule('jobs/check-model', {
  every: '60 minutes',
  job: checkModel,
  payload: {},
});
