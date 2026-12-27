import type { FitDepth } from '@repo/jobs/contract/fit-checks';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import type { FitStop } from '@repo/jobs/contract/hard-stops';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import type { FitProblem } from '@repo/jobs/contract/problems';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import type { ListingSnapshot } from '@repo/jobs/jobs/job-alerts';
import { askDeepFit } from '@repo/jobs/jobs/rate-deep';
import { screenSinglePosting } from '@repo/jobs/jobs/screen-single';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as DeepAttempts from '@repo/jobs/repo/deep-attempts';
import * as Fits from '@repo/jobs/repo/fits';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import * as Fit from '@repo/jobs/service/fit';
import type { BankRecords, CheckedFit } from '@repo/jobs/service/fit';
import * as PromptGuardModule from '@repo/jobs/service/prompt-guard';
import * as ModelModule from '@repo/model/service/model';
import * as DatabaseModule from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

export type FitOutcome =
  | { readonly state: 'failed'; readonly problem: Exclude<FitProblem, ''> }
  | {
      readonly state: 'rated';
      readonly fit: CheckedFit;
      readonly depth: FitDepth;
      readonly confidence: number;
      readonly bankVersion: string;
    }
  | {
      readonly state: 'stopped';
      readonly stops: ReadonlyArray<FitStop>;
      readonly bankVersion: string;
    };

function finishedRow(
  base: FitRow,
  outcome: Extract<FitOutcome, { state: 'rated' | 'stopped' }>,
  stoppedSummary: string,
  at: Date,
): FitRow {
  const done = { state: 'rated', problem: '', bankVersion: outcome.bankVersion, ratedAt: at };
  if (outcome.state === 'stopped') {
    return {
      ...base,
      ...Fits.storedChecks(FitChecks.noChecks),
      ...done,
      depth: 'deep',
      confidence: 0,
      score: 1,
      recommendation: 'Skip',
      summary: stoppedSummary,
      strengths: [],
      gaps: [],
      technologies: [],
      stops: outcome.stops,
    };
  }
  return {
    ...base,
    ...Fits.storedChecks(outcome.fit),
    ...done,
    depth: outcome.depth,
    confidence: outcome.confidence,
    deepRequestedAt:
      outcome.depth === 'deep' ? (base.deepRequestedAt ?? base.requestedAt) : base.deepRequestedAt,
  };
}

/** Persists a fit outcome (or failure) and queues an auto-resume only for clean deep Saved jobs. */
export function commitFitResult(params: {
  readonly organizationId: string;
  readonly jobId: string;
  readonly key: string;
  readonly asked: boolean;
  readonly outcome: FitOutcome;
  readonly stoppedSummary: string;
  readonly makeBlankFit: (organizationId: string, id: string, at: Date) => FitRow;
  readonly alerts?: ReadonlyArray<PromptAlert>;
  readonly expectedListing?: ListingSnapshot;
  readonly expectedRequestedAt?: number | undefined;
  readonly allowQuickUpgrade?: boolean;
  readonly onQuickSaved?: (tx: SqlDatabase) => Effect.Effect<void, unknown, Outbox>;
}) {
  return JobAlerts.commitFitOutcome(
    params.organizationId,
    params.jobId,
    params.key,
    params.asked,
    (base, at) =>
      params.outcome.state === 'failed'
        ? {
            ...base,
            state: 'failed',
            problem: params.outcome.problem,
            ...(params.asked ? { deepRequestedAt: base.deepRequestedAt ?? base.requestedAt } : {}),
          }
        : finishedRow(base, params.outcome, params.stoppedSummary, at),
    params.alerts ?? [],
    params.expectedListing,
    params.expectedRequestedAt,
    params.makeBlankFit,
    (tx, savedJob) => {
      if (params.outcome.state === 'rated' && savedJob.stage === 'Saved') {
        if (params.outcome.depth === 'deep' && savedJob.promptAlerts.length === 0) {
          return WriteResume.queueResume(
            tx,
            params.organizationId,
            params.jobId,
            `${params.key}:resume`,
            true,
          );
        }
        if (params.outcome.depth === 'quick' && params.onQuickSaved) {
          return params.onQuickSaved(tx).pipe(Effect.as([]));
        }
      }
      return Effect.succeed([]);
    },
    params.allowQuickUpgrade ?? false,
  );
}

function abandonAutoFit(p: {
  readonly organizationId: string;
  readonly jobId: string;
  readonly key: string;
  readonly expectedListing: ListingSnapshot;
  readonly expectedRequestedAt: number | undefined;
}) {
  return p.expectedRequestedAt === undefined
    ? JobAlerts.commitJobAlerts(p.organizationId, p.jobId, [], `${p.key}:alerts`, p.expectedListing)
    : JobAlerts.releaseAutoProblem(
        p.organizationId,
        p.jobId,
        `${p.key}:end`,
        p.expectedListing,
        p.expectedRequestedAt,
      );
}

type QuickFitParams = FitRunBase & {
  readonly onQuickSaved?: (tx: SqlDatabase) => Effect.Effect<void, unknown, Outbox>;
};

/** Runs quick Laya career screening for one auto-queued job without claiming LLM capacity. */
export function runQuickFit(params: QuickFitParams) {
  return Effect.gen(function* () {
    let { expectedRequestedAt } = params;
    if (params.rawJob.posting.trim() === '') {
      yield* abandonAutoFit({ ...params, expectedRequestedAt });
      return;
    }
    if (expectedRequestedAt === undefined) {
      const claim = yield* JobAlerts.claimAutoRating(
        params.organizationId,
        params.jobId,
        params.key,
        false,
        params.expectedListing,
        params.makeBlankFit,
        false,
        false,
      );
      if (!claim.claimed) {
        return;
      }
      expectedRequestedAt = claim.requestedAt;
    }
    const verdict = yield* screenSinglePosting(
      params.organizationId,
      params.bank,
      params.preferences,
      params.scrubbedJob,
      params.at,
    );
    if (!verdict) {
      yield* abandonAutoFit({ ...params, expectedRequestedAt });
      return;
    }
    const fit: CheckedFit = {
      ...FitChecks.noChecks,
      score: verdict.score,
      recommendation: verdict.recommendation,
      summary: verdict.summary,
      strengths: [],
      gaps: verdict.gaps,
      technologies: verdict.technologies,
      qualifications: verdict.qualifications,
      skills: verdict.skills,
      level: verdict.level,
      gapTypes: verdict.gapTypes,
    };
    yield* commitFitResult({
      ...params,
      key: `${params.key}:end`,
      asked: false,
      outcome: {
        state: 'rated',
        fit: PromptGuardModule.sanitizeCheckedFit(
          fit,
          PromptGuard.allAvoidTermsOf(params.preAlerts),
        ),
        depth: 'quick',
        confidence: verdict.confidence,
        bankVersion: params.bankVersion,
      },
      alerts: [],
      expectedRequestedAt,
      allowQuickUpgrade: false,
    });
  });
}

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

type FitRunBase = {
  readonly organizationId: string;
  readonly jobId: string;
  readonly key: string;
  readonly rawJob: JobRow;
  readonly scrubbedJob: JobRow;
  readonly preAlerts: ReadonlyArray<PromptAlert>;
  readonly expectedListing: ListingSnapshot;
  readonly expectedRequestedAt: number | undefined;
  readonly bank: BankRecords;
  readonly bankVersion: string;
  readonly preferences: PreferenceLists;
  readonly stoppedSummary: string;
  readonly makeBlankFit: (organizationId: string, id: string, at: Date) => FitRow;
  readonly at: Date;
};

type DeepFitParams = FitRunBase & {
  readonly asked: boolean;
  readonly allowQuickUpgrade: boolean;
  readonly wasQuick: boolean;
};

/** Validates, claims, executes, and commits (or restores) one deep fit rating. */
export function runDeepFit(params: DeepFitParams) {
  return Effect.gen(function* () {
    const model = yield* ModelModule.Model;
    const prompt = Fit.bankPromptOf(params.bank, params.preferences);
    const problem = deepProblemOf(params.rawJob, model.connected, prompt.factIdOf.size);
    let { expectedRequestedAt } = params;
    const finish = (outcome: FitOutcome, alerts: ReadonlyArray<PromptAlert> = []) =>
      commitFitResult({
        ...params,
        key: `${params.key}:end`,
        outcome,
        alerts,
        expectedRequestedAt,
      });
    if (problem) {
      yield* params.asked
        ? finish({ state: 'failed', problem })
        : abandonAutoFit({ ...params, expectedRequestedAt });
      return;
    }
    if (expectedRequestedAt === undefined) {
      const claim = yield* JobAlerts.claimAutoRating(
        params.organizationId,
        params.jobId,
        params.key,
        params.asked,
        params.expectedListing,
        params.makeBlankFit,
        params.allowQuickUpgrade,
        true,
      );
      if (!claim.claimed) {
        return;
      }
      expectedRequestedAt = claim.requestedAt;
    } else if (params.asked) {
      yield* DeepAttempts.recordDeepAttempt(yield* DatabaseModule.Database, {
        organizationId: params.organizationId,
        id: `${params.key}:attempt`,
        jobId: params.jobId,
        requestedAt: new Date(expectedRequestedAt),
      });
    }
    const { outcome, modelAlerts } = yield* askDeepFit({
      organizationId: params.organizationId,
      bank: params.bank,
      bankVersion: params.bankVersion,
      prompt,
      rawJob: params.rawJob,
      scrubbedJob: params.scrubbedJob,
      preAlerts: params.preAlerts,
      at: params.at,
    });
    if (outcome.state === 'failed' && !params.asked && params.wasQuick) {
      yield* abandonAutoFit({ ...params, expectedRequestedAt });
      return;
    }
    yield* finish(outcome, modelAlerts);
  });
}
