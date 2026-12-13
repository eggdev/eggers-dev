import { bankVersionOf } from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { preferenceListsOf } from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import {
  allAvoidTermsOf,
  reconcilePromptAlerts,
  scrubListingWithAlerts,
} from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import { isAllInjectionPosting } from '@repo/jobs/jobs/job-alerts';
import {
  canStartBatch,
  defaultScreenBudgetMs,
  timedDecideBatch,
} from '@repo/jobs/jobs/screen-budget';
import type { ScreenOptions } from '@repo/jobs/jobs/screen-budget';
import { findPreferences } from '@repo/jobs/repo/jobs';
import type { FitRow, JobRow, ScreenedRow } from '@repo/jobs/repo/schema';
import { findScreenedAmong } from '@repo/jobs/repo/screened';
import type { BankRecords } from '@repo/jobs/service/fit';
import { hardStopsOf } from '@repo/jobs/service/hard-stops';
import { sanitizeFitForResume } from '@repo/jobs/service/prompt-guard';
import {
  careerProfileOf,
  evaluateTriage,
  postingContentHash,
  postingStateOf,
  quickFitRowOf,
  targetFamiliesOf,
  triageChunkSize,
  triageMaxLen,
  triageQuestions,
} from '@repo/jobs/service/triage';
import type { JobFamily } from '@repo/jobs/service/triage';
import { DecisionModel } from '@repo/model/service/decision-model';
import type { DecisionResult } from '@repo/model/service/decision-model';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import { Database } from '@repo/sync/service/database';
import { Clock, Effect } from 'effect';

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

type CleanCandidate = {
  readonly candidate: TriageCandidate;
  readonly promptAlerts: ReadonlyArray<PromptAlert>;
};

type PreparedCandidate = {
  readonly candidate: TriageCandidate;
  readonly scrubbed: Pick<
    TriageCandidate,
    'company' | 'title' | 'place' | 'posting' | 'department' | 'workplace' | 'employment' | 'pay'
  >;
  readonly promptAlerts: ReadonlyArray<PromptAlert>;
  readonly contentHash: string;
};

function dedupeCandidates(candidates: ReadonlyArray<TriageCandidate>): Array<TriageCandidate> {
  const unique: Array<TriageCandidate> = [];
  const seenKeys = new Set<string>();
  for (const candidate of candidates) {
    if (!seenKeys.has(candidate.postingKey)) {
      seenKeys.add(candidate.postingKey);
      unique.push(candidate);
    }
  }
  return unique;
}

function splitDeterministicSpam(
  organizationId: string,
  unique: ReadonlyArray<TriageCandidate>,
  at: Date,
) {
  const rejectedKeys = new Set<string>();
  const screenedRows: Array<ScreenedRow> = [];
  const clean: Array<CleanCandidate> = [];
  for (const candidate of unique) {
    const promptAlerts = reconcilePromptAlerts(
      [],
      {
        company: candidate.company,
        title: candidate.title,
        department: candidate.department,
        posting: candidate.posting,
      },
      candidate.stealthAlerts ?? [],
    );
    if (isAllInjectionPosting({ ...candidate, promptAlerts })) {
      rejectedKeys.add(candidate.postingKey);
      screenedRows.push({
        organizationId,
        postingKey: candidate.postingKey,
        contentHash: postingContentHash(candidate),
        profileVersion: 'deterministic',
        decision: 'reject',
        score: 1,
        confidence: 100,
        screenedAt: at,
      });
    } else {
      clean.push({ candidate, promptAlerts });
    }
  }
  return { rejectedKeys, screenedRows, clean };
}

function prepareCandidates(params: {
  readonly clean: ReadonlyArray<CleanCandidate>;
  readonly cached: ReadonlyMap<string, ScreenedRow>;
  readonly preferences: PreferenceLists;
  readonly profileVersion: string;
  readonly rejectedKeys: Set<string>;
}) {
  const toScreen: Array<PreparedCandidate> = [];

  for (const { candidate, promptAlerts } of params.clean) {
    const cleaned = scrubListingWithAlerts(candidate, promptAlerts);
    const scrubbed = { ...candidate, ...cleaned };
    if (hardStopsOf(scrubbed, params.preferences).length > 0) {
      // Keep hard-stopped postings so `rateNewJobs` records explicit Skip · hard stop.
      continue;
    }

    const contentHash = postingContentHash(scrubbed);
    const hit = params.cached.get(candidate.postingKey);
    if (
      hit &&
      hit.decision === 'reject' &&
      hit.contentHash === contentHash &&
      hit.profileVersion === params.profileVersion
    ) {
      params.rejectedKeys.add(candidate.postingKey);
      continue;
    }

    toScreen.push({ candidate, scrubbed, promptAlerts, contentHash });
  }

  return toScreen;
}

type VerdictContext = {
  readonly organizationId: string;
  readonly targetFamilies: ReadonlySet<JobFamily>;
  readonly bank: BankRecords;
  readonly bankVersion: string;
  readonly profileVersion: string;
  readonly at: Date;
  readonly rejectedKeys: Set<string>;
  readonly quickFits: Map<string, FitRow>;
  readonly screenedRows: Array<ScreenedRow>;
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
    const verdict = evaluateTriage(result, ctx.targetFamilies, item.scrubbed, ctx.bank, ctx.at);
    ctx.screenedRows.push({
      organizationId: ctx.organizationId,
      postingKey: item.candidate.postingKey,
      contentHash: item.contentHash,
      profileVersion: ctx.profileVersion,
      decision: verdict.keep ? 'keep' : 'reject',
      score: verdict.score,
      confidence: verdict.confidence,
      screenedAt: ctx.at,
    });
    if (verdict.keep) {
      const rawFit = quickFitRowOf(
        ctx.organizationId,
        item.candidate.jobId,
        verdict,
        ctx.bankVersion,
        ctx.at,
      );
      ctx.quickFits.set(
        item.candidate.postingKey,
        sanitizeFitForResume(rawFit, allAvoidTermsOf(item.promptAlerts)),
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
    let maxBatchMs = initialMaxBatchMs;
    for (let offset = startOffset; offset < toScreen.length; offset += triageChunkSize) {
      if (
        !canStartBatch(yield* Clock.currentTimeMillis, localDeadline, options?.budget, maxBatchMs)
      ) {
        if (mode === 'defer') {
          for (const entry of toScreen.slice(offset)) {
            deferredKeys.add(entry.candidate.postingKey);
          }
        }
        yield* Effect.logWarning('Laya screening budget reached; stopping incremental sweep', {
          screened: offset,
          deferred: deferredKeys.size,
          mode,
        });
        break;
      }
      const chunk = toScreen.slice(offset, offset + triageChunkSize);
      const { batch: nextBatch, durationMs } = yield* timedDecideBatch(
        decision,
        chunk.map((item) => postingStateOf(item.scrubbed)),
        triageQuestions,
        triageMaxLen,
        options?.budget,
      );
      maxBatchMs = Math.max(maxBatchMs, durationMs);
      if (nextBatch._tag === 'Failure') {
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
    const unique = dedupeCandidates(candidates);
    const { rejectedKeys, screenedRows, clean } = splitDeterministicSpam(
      organizationId,
      unique,
      at,
    );
    const deferredKeys = new Set<string>();
    const quickFits = new Map<string, FitRow>();
    const decision = yield* DecisionModel;
    if (!decision.connected || clean.length === 0) {
      return { rejectedKeys, deferredKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
    }
    const db = yield* Database;
    const bank = yield* bankRecordsOf(db, organizationId);
    const preferences = preferenceListsOf(yield* findPreferences(db, organizationId));
    const profile = yield* profileRecordOf(db, organizationId);
    const career = careerProfileOf(bank, preferences, profile);
    if (career === null) {
      return { rejectedKeys, deferredKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
    }

    const cached = yield* findScreenedAmong(
      db,
      organizationId,
      clean.map((item) => item.candidate.postingKey),
    );
    const toScreen = prepareCandidates({
      clean,
      cached,
      preferences,
      profileVersion: career.version,
      rejectedKeys,
    });

    if (toScreen.length === 0) {
      return { rejectedKeys, deferredKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
    }

    const startMs = yield* Clock.currentTimeMillis;
    const localDeadline = startMs + (options?.maxDurationMs ?? defaultScreenBudgetMs);
    const mode = options?.onBudgetExceeded ?? 'defer';
    if (!canStartBatch(startMs, localDeadline, options?.budget, 0)) {
      if (mode === 'defer') {
        for (const entry of toScreen) {
          deferredKeys.add(entry.candidate.postingKey);
        }
      }
      yield* Effect.logWarning('Laya screening deadline reached before first chunk', {
        screened: 0,
        deferred: deferredKeys.size,
        mode,
      });
      return { rejectedKeys, deferredKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
    }

    const firstChunk = toScreen.slice(0, Math.max(1, triageChunkSize - 1));
    const { batch: firstBatch, durationMs: firstDuration } = yield* timedDecideBatch(
      decision,
      [career.state, ...firstChunk.map((item) => postingStateOf(item.scrubbed))],
      triageQuestions,
      triageMaxLen,
      options?.budget,
    );

    if (firstBatch._tag === 'Failure') {
      yield* Effect.logWarning('Laya batch screening unavailable; failing open', {
        problem: firstBatch.failure.problem,
        candidates: toScreen.length,
      });
      return { rejectedKeys, deferredKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
    }

    const [profileResult, ...firstResults] = firstBatch.success;
    const targetFamilies = profileResult ? targetFamiliesOf(profileResult) : null;
    if (targetFamilies === null) {
      yield* Effect.logWarning('Laya career profile ambiguous; failing open', {
        candidates: toScreen.length,
      });
      return { rejectedKeys, deferredKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
    }

    const ctx: VerdictContext = {
      organizationId,
      targetFamilies,
      bank,
      bankVersion: bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies),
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

    return { rejectedKeys, deferredKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
  });
}
