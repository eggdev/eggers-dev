import * as Tree from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import * as Preferences from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import * as ScreenBudget from '@repo/jobs/jobs/screen-budget';
import type { ScreenOptions } from '@repo/jobs/jobs/screen-budget';
import * as ScreenPrepare from '@repo/jobs/jobs/screen-prepare';
import type { PreparedCandidate } from '@repo/jobs/jobs/screen-prepare';
import * as Jobs from '@repo/jobs/repo/jobs';
import type { ScreenedRow } from '@repo/jobs/repo/rows-boards';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import * as Screened from '@repo/jobs/repo/screened';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as PromptGuardModule from '@repo/jobs/service/prompt-guard';
import * as Triage from '@repo/jobs/service/triage';
import type { JobFamily } from '@repo/jobs/service/triage';
import { DecisionModel } from '@repo/model/service/decision-model';
import type { DecisionResult } from '@repo/model/service/decision-model';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import * as DatabaseModule from '@repo/sync/service/database';
import { Effect, Result } from 'effect';

/**
 * Rapid-triage gate for external job discovery (`pullBoards`, `readCatalog`,
 * `readHackerNews`, `readX`). Must run OUTSIDE any SQLite commit transaction so
 * `DecisionModel` RPC calls never hold open a DB transaction lock.
 */

export type TriageCandidate = {
  readonly jobId: string;
  readonly postingKey: string;
  readonly company: string;
  readonly title: string;
  readonly place: string;
  readonly posting: string;
  readonly department: string;
  readonly url?: string;
  readonly workplace: JobRow['workplace'];
  readonly employment: string;
  readonly pay: string;
  readonly stealthAlerts?: ReadonlyArray<PromptAlert>;
};

export type ScreeningOutcome = {
  readonly rejectedKeys: ReadonlySet<string>;
  readonly deferredKeys: ReadonlySet<string>;
  readonly quickFits: ReadonlyMap<string, FitRow>;
  readonly screenedRows: ReadonlyArray<ScreenedRow>;
};

export const emptyScreening: ScreeningOutcome = {
  rejectedKeys: new Set<string>(),
  deferredKeys: new Set<string>(),
  quickFits: new Map<string, FitRow>(),
  screenedRows: [],
};

type VerdictContext = {
  readonly organizationId: string;
  readonly targetFamilies: ReadonlySet<JobFamily>;
  readonly preferences: PreferenceLists;
  readonly bank: BankRecords;
  readonly bankVersion: string;
  readonly profileVersion: string;
  readonly at: Date;
  readonly rejectedKeys: Set<string>;
  readonly quickFits: Map<string, FitRow>;
  readonly screenedRows: ScreenedRow[];
};

function recordChunkVerdicts(
  ctx: VerdictContext,
  chunk: ReadonlyArray<PreparedCandidate>,
  results: ReadonlyArray<DecisionResult>,
) {
  for (const [index, item] of chunk.entries()) {
    const result = results[index];
    if (!result) {
      continue;
    }
    const verdict = Triage.evaluateTriage(
      result,
      ctx.targetFamilies,
      item.scrubbed,
      ctx.bank,
      ctx.at,
      ctx.preferences,
    );
    ctx.screenedRows.push(
      Screened.screenedRowOf({
        organizationId: ctx.organizationId,
        postingKey: item.candidate.postingKey,
        contentHash: item.contentHash,
        profileVersion: ctx.profileVersion,
        decision: verdict.keep ? 'keep' : 'reject',
        score: verdict.score,
        confidence: verdict.confidence,
        screenedAt: ctx.at,
        ...ScreenPrepare.screenedMeta(item.candidate, item.promptAlerts, item.scrubbed),
      }),
    );
    if (verdict.keep) {
      const rawFit = Triage.quickFitRowOf(
        ctx.organizationId,
        item.candidate.jobId,
        verdict,
        ctx.bankVersion,
        ctx.at,
      );
      ctx.quickFits.set(
        item.candidate.postingKey,
        PromptGuardModule.sanitizeFitForResume(
          rawFit,
          PromptGuard.allAvoidTermsOf(item.promptAlerts),
        ),
      );
    } else {
      ctx.rejectedKeys.add(item.candidate.postingKey);
    }
  }
}

/**
 * Screens newly discovered candidates with Laya before storing rows in `jobs_jobs`.
 * Always drops deterministic 100%-injection spam first even when Laya is disconnected
 * or the owner has not set a career direction yet, while failing open on clean roles.
 */
function deferRemainder(
  deferredKeys: Set<string>,
  items: ReadonlyArray<PreparedCandidate>,
  mode: string,
) {
  if (mode === 'defer') {
    for (const entry of items) {
      deferredKeys.add(entry.candidate.postingKey);
    }
  }
}

function screenRemainingChunks(
  ctx: VerdictContext,
  decision: DecisionModel['Service'],
  toScreen: ReadonlyArray<PreparedCandidate>,
  startOffset: number,
  localDeadline: number,
  initialMaxBatchMs: number,
  options: ScreenOptions | undefined,
  deferredKeys: Set<string>,
) {
  return Effect.gen(function* () {
    const mode = options?.onBudgetExceeded ?? 'defer';
    const budget = options?.budget;
    let maxBatchMs = initialMaxBatchMs;
    for (let offset = startOffset; offset < toScreen.length; offset += Triage.triageChunkSize) {
      const nowMs = yield* ScreenBudget.budgetClockMillis(budget);
      if (!ScreenBudget.canStartBatch(nowMs, localDeadline, budget, maxBatchMs)) {
        deferRemainder(deferredKeys, toScreen.slice(offset), mode);
        yield* Effect.logWarning('Laya screening budget reached; stopping incremental sweep', {
          screened: offset,
          deferred: deferredKeys.size,
          mode,
        });
        break;
      }
      const chunk = toScreen.slice(offset, offset + Triage.triageChunkSize);
      const { batch: nextBatch, durationMs } = yield* ScreenBudget.timedDecideBatch(
        decision,
        chunk.map((item) => Triage.postingStateOf(item.scrubbed)),
        Triage.triageQuestions,
        Triage.triageMaxLen,
        options?.budget,
      );
      maxBatchMs = Math.max(maxBatchMs, durationMs);
      if (Result.isFailure(nextBatch)) {
        yield* Effect.logWarning(
          'Laya batch chunk failed; keeping completed chunks and failing open on remaining candidates',
          { problem: nextBatch.failure.problem, remaining: toScreen.length - offset },
        );
        break;
      }
      recordChunkVerdicts(ctx, chunk, nextBatch.success);
    }
  });
}

export function screenDiscovered(
  organizationId: string,
  candidates: ReadonlyArray<TriageCandidate>,
  at: Date,
  options?: ScreenOptions,
) {
  return Effect.gen(function* () {
    if (candidates.length === 0) {
      return emptyScreening;
    }
    const unique = ScreenPrepare.dedupeCandidates(candidates);
    const { rejectedKeys, screenedRows, clean } = ScreenPrepare.splitDeterministicSpam(
      organizationId,
      unique,
      at,
    );
    const deferredKeys = new Set<string>();
    const quickFits = new Map<string, FitRow>();
    const outcome: ScreeningOutcome = { rejectedKeys, deferredKeys, quickFits, screenedRows };
    const decision = yield* DecisionModel;
    if (!decision.connected || clean.length === 0) {
      return outcome;
    }
    const db = yield* DatabaseModule.Database;
    const bank = yield* bankRecordsOf(db, organizationId);
    const preferences = Preferences.preferenceListsOf(
      yield* Jobs.findPreferences(db, organizationId),
    );
    const profile = yield* profileRecordOf(db, organizationId);
    const career = Triage.careerProfileOf(bank, preferences, profile);
    if (career === null) {
      return outcome;
    }

    const cached = yield* Screened.findScreenedAmong(
      db,
      organizationId,
      clean.map((item) => item.candidate.postingKey),
    );
    const toScreen = ScreenPrepare.prepareCandidates({
      clean,
      cached,
      preferences,
      profileVersion: career.version,
      rejectedKeys,
    });

    if (toScreen.length === 0) {
      return outcome;
    }
    const startMs = yield* ScreenBudget.budgetClockMillis(options?.budget);
    const localDeadline = startMs + (options?.maxDurationMs ?? ScreenBudget.defaultScreenBudgetMs);
    const mode = options?.onBudgetExceeded ?? 'defer';
    if (!ScreenBudget.canStartBatch(startMs, localDeadline, options?.budget, 0)) {
      deferRemainder(deferredKeys, toScreen, mode);
      yield* Effect.logWarning('Laya screening deadline reached before first chunk', {
        screened: 0,
        deferred: deferredKeys.size,
        mode,
      });
      return outcome;
    }
    const firstChunk = toScreen.slice(0, Math.max(1, Triage.triageChunkSize - 1));
    const { batch: firstBatch, durationMs: firstDuration } = yield* ScreenBudget.timedDecideBatch(
      decision,
      [career.state, ...firstChunk.map((item) => Triage.postingStateOf(item.scrubbed))],
      Triage.triageQuestions,
      Triage.triageMaxLen,
      options?.budget,
    );
    if (Result.isFailure(firstBatch)) {
      yield* Effect.logWarning('Laya batch screening unavailable; failing open', {
        problem: firstBatch.failure.problem,
        candidates: toScreen.length,
      });
      return outcome;
    }
    const [profileResult, ...firstResults] = firstBatch.success;
    const targetFamilies = profileResult ? Triage.targetFamiliesOf(profileResult) : null;
    if (targetFamilies === null) {
      yield* Effect.logWarning('Laya career profile ambiguous; failing open', {
        candidates: toScreen.length,
      });
      return outcome;
    }
    const ctx: VerdictContext = {
      organizationId,
      targetFamilies,
      preferences,
      bank,
      bankVersion: Tree.bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies),
      profileVersion: career.version,
      at,
      rejectedKeys,
      quickFits,
      screenedRows,
    };
    recordChunkVerdicts(ctx, firstChunk, firstResults);
    yield* screenRemainingChunks(
      ctx,
      decision,
      toScreen,
      firstChunk.length,
      localDeadline,
      firstDuration,
      options,
      deferredKeys,
    );
    return outcome;
  });
}
