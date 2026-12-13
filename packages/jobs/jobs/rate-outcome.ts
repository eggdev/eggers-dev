import { findTechnologies } from '@repo/bank/contract/technologies';
import type { FitDepth } from '@repo/jobs/contract/fit-checks';
import { noChecks } from '@repo/jobs/contract/fit-checks';
import type { FitStop } from '@repo/jobs/contract/hard-stops';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import { fitProblemOf } from '@repo/jobs/contract/problems';
import type { FitProblem } from '@repo/jobs/contract/problems';
import { allAvoidTermsOf } from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import {
  claimAutoRating,
  commitFitOutcome,
  commitJobAlerts,
  releaseAutoProblem,
} from '@repo/jobs/jobs/job-alerts';
import type { ListingSnapshot } from '@repo/jobs/jobs/job-alerts';
import { screenSinglePosting } from '@repo/jobs/jobs/screen-single';
import { queueResume } from '@repo/jobs/jobs/write-resume';
import { recordDeepAttempt } from '@repo/jobs/repo/deep-attempts';
import { storedChecks } from '@repo/jobs/repo/fits';
import type { FitRow, JobRow } from '@repo/jobs/repo/schema';
import { bankPromptOf, checkedFit, fitInstructions, postingPromptOf } from '@repo/jobs/service/fit';
import type { BankRecords, CheckedFit } from '@repo/jobs/service/fit';
import { decodeFitAnswer, fitAnswerSchema } from '@repo/jobs/service/fit-answer';
import {
  fullMatchOf,
  postingTextsOf,
  technologyMatchOf,
} from '@repo/jobs/service/fit-technologies';
import { studioGapsOf } from '@repo/jobs/service/level';
import { sanitizeCheckedFit, verifiedModelAlerts } from '@repo/jobs/service/prompt-guard';
import { postingSectionsOf } from '@repo/jobs/service/qualifications';
import { Model } from '@repo/model/service/model';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/**
 * The room the model has for its thinking and its answer. A rating thinks
 * for 6,000 to 8,000 tokens on a small bank, so a large bank has room too.
 */
const answerTokens = 32_000;

export type BankPrompt = ReturnType<typeof bankPromptOf>;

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

/** The studio's level check as one line of the prompt. */
function levelLineOf(studio: ReturnType<typeof studioGapsOf>): string {
  if (studio.level === 'match') {
    return "the posting's level matches the bank's roles.";
  }
  const gap = studio.gaps.find((item) => item.type === 'experience');
  return gap ? gap.text : 'the posting or the bank names no level to compare.';
}

/**
 * The row of a finished rating. A rating that a hard stop ended is Skip,
 * with the score 1 so every list sorts it last, the stops as its reason and
 * nothing else: no model read the job.
 */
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
      ...storedChecks(noChecks),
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
    ...storedChecks(outcome.fit),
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
  readonly expectedRequestedAt?: number;
  readonly allowQuickUpgrade?: boolean;
  readonly onQuickSaved?: (tx: DrizzleDatabase) => Effect.Effect<void, unknown, Outbox>;
}) {
  return commitFitOutcome(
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
          return queueResume(tx, params.organizationId, params.jobId, `${params.key}:resume`, true);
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
    ? commitJobAlerts(p.organizationId, p.jobId, [], `${p.key}:alerts`, p.expectedListing)
    : releaseAutoProblem(
        p.organizationId,
        p.jobId,
        `${p.key}:end`,
        p.expectedListing,
        p.expectedRequestedAt,
      );
}

type QuickFitParams = FitRunBase & {
  readonly onQuickSaved?: (tx: DrizzleDatabase) => Effect.Effect<void, unknown, Outbox>;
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
      const claim = yield* claimAutoRating(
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
      ...noChecks,
      score: verdict.score,
      recommendation: verdict.recommendation,
      summary: verdict.summary,
      strengths: [],
      gaps: verdict.gaps,
      technologies: verdict.technologies,
      level: verdict.level,
      gapTypes: verdict.gapTypes,
    };
    yield* commitFitResult({
      ...params,
      key: `${params.key}:end`,
      asked: false,
      outcome: {
        state: 'rated',
        fit: sanitizeCheckedFit(fit, allAvoidTermsOf(params.preAlerts)),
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

/** Runs the deep LLM analysis for one scrubbed job and checks grounded claims and prompt alerts. */
function askDeepFit(params: {
  readonly bank: BankRecords;
  readonly bankVersion: string;
  readonly prompt: BankPrompt;
  readonly rawJob: JobRow;
  readonly scrubbedJob: JobRow;
  readonly preAlerts: ReadonlyArray<PromptAlert>;
  readonly at: Date;
}) {
  return Effect.gen(function* () {
    const model = yield* Model;
    const texts = postingTextsOf(params.scrubbedJob);
    const technologies = technologyMatchOf(findTechnologies(texts), params.bank);
    const sections = postingSectionsOf(params.scrubbedJob.posting);
    const studio = studioGapsOf(params.scrubbedJob, params.bank.roles, params.at);
    const answer = yield* model
      .ask({
        instructions: fitInstructions,
        context: params.prompt.context,
        question: postingPromptOf(params.scrubbedJob, {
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
        ? verifiedModelAlerts(answer.success.output.promptAlerts, params.scrubbedJob, params.rawJob)
        : [];
    const avoidTerms = allAvoidTermsOf([...params.preAlerts, ...modelAlerts]);
    const outcome: FitOutcome =
      answer._tag === 'Failure'
        ? { state: 'failed', problem: fitProblemOf(answer.failure.problem) }
        : {
            state: 'rated',
            depth: 'deep',
            confidence: 0,
            fit: sanitizeCheckedFit(
              checkedFit(
                answer.success.output,
                params.prompt,
                params.scrubbedJob.posting,
                fullMatchOf(
                  technologies,
                  answer.success.output.technologies ?? [],
                  texts,
                  params.bank,
                ),
                { sections, texts, level: studio.level, gaps: studio.gaps },
              ),
              avoidTerms,
            ),
            bankVersion: params.bankVersion,
          };
    return { outcome, modelAlerts };
  });
}

/** Validates, claims, executes, and commits (or restores) one deep fit rating. */
export function runDeepFit(params: DeepFitParams) {
  return Effect.gen(function* () {
    const model = yield* Model;
    const prompt = bankPromptOf(params.bank, params.preferences);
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
      const claim = yield* claimAutoRating(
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
      yield* recordDeepAttempt(yield* Database, {
        organizationId: params.organizationId,
        id: `${params.key}:attempt`,
        jobId: params.jobId,
        requestedAt: new Date(expectedRequestedAt),
      });
    }
    const { outcome, modelAlerts } = yield* askDeepFit({ ...params, prompt });
    if (outcome.state === 'failed' && !params.asked && params.wasQuick) {
      yield* abandonAutoFit({ ...params, expectedRequestedAt });
      return;
    }
    yield* finish(outcome, modelAlerts);
  });
}
