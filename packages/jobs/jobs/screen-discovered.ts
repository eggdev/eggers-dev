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
  triageQuestions,
} from '@repo/jobs/service/triage';
import { DecisionModel } from '@repo/model/service/decision-model';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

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
  readonly quickFits: ReadonlyMap<string, FitRow>;
  readonly screenedRows: ReadonlyArray<ScreenedRow>;
};

export const emptyScreening: ScreeningOutcome = {
  rejectedKeys: new Set<string>(),
  quickFits: new Map<string, FitRow>(),
  screenedRows: [],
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

function prepareCandidates(params: {
  readonly organizationId: string;
  readonly unique: ReadonlyArray<TriageCandidate>;
  readonly cached: ReadonlyMap<string, ScreenedRow>;
  readonly preferences: PreferenceLists;
  readonly profileVersion: string;
  readonly at: Date;
}) {
  const rejectedKeys = new Set<string>();
  const screenedRows: Array<ScreenedRow> = [];
  const toScreen: Array<PreparedCandidate> = [];

  for (const candidate of params.unique) {
    const promptAlerts = reconcilePromptAlerts(
      [],
      { company: candidate.company, title: candidate.title, posting: candidate.posting },
      candidate.stealthAlerts ?? [],
    );
    if (isAllInjectionPosting({ ...candidate, promptAlerts })) {
      rejectedKeys.add(candidate.postingKey);
      screenedRows.push({
        organizationId: params.organizationId,
        postingKey: candidate.postingKey,
        contentHash: postingContentHash(candidate),
        profileVersion: params.profileVersion,
        decision: 'reject',
        score: 1,
        confidence: 100,
        screenedAt: params.at,
      });
      continue;
    }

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
      rejectedKeys.add(candidate.postingKey);
      continue;
    }

    toScreen.push({ candidate, scrubbed, promptAlerts, contentHash });
  }

  return { rejectedKeys, screenedRows, toScreen };
}

/**
 * Screens newly discovered candidates with Laya before storing rows in `jobs_jobs`.
 * Fails open (keeping uncached clean candidates) when Laya is disconnected, errors,
 * or the owner has not set a career direction yet, while still filtering 100%-injection
 * spam when screening is active.
 */
export function screenDiscovered(
  organizationId: string,
  candidates: ReadonlyArray<TriageCandidate>,
  at: Date,
) {
  return Effect.gen(function* () {
    if (candidates.length === 0) {
      return emptyScreening;
    }
    const decision = yield* DecisionModel;
    if (!decision.connected) {
      return emptyScreening;
    }
    const db = yield* Database;
    const bank = yield* bankRecordsOf(db, organizationId);
    const preferences = preferenceListsOf(yield* findPreferences(db, organizationId));
    const profile = yield* profileRecordOf(db, organizationId);
    const career = careerProfileOf(bank, preferences, profile);
    if (career === null) {
      return emptyScreening;
    }

    const unique = dedupeCandidates(candidates);
    const cached = yield* findScreenedAmong(
      db,
      organizationId,
      unique.map((item) => item.postingKey),
    );
    const { rejectedKeys, screenedRows, toScreen } = prepareCandidates({
      organizationId,
      unique,
      cached,
      preferences,
      profileVersion: career.version,
      at,
    });
    const quickFits = new Map<string, FitRow>();

    if (toScreen.length === 0) {
      return { rejectedKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
    }

    const batch = yield* decision
      .decideBatch({
        states: [career.state, ...toScreen.map((item) => postingStateOf(item.scrubbed))],
        questions: triageQuestions,
      })
      .pipe(Effect.result);

    if (batch._tag === 'Failure') {
      yield* Effect.logWarning('Laya batch screening unavailable; failing open', {
        problem: batch.failure.problem,
        candidates: toScreen.length,
      });
      return { rejectedKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
    }

    const [profileResult, ...candidateResults] = batch.success;
    const targetFamilies = profileResult ? targetFamiliesOf(profileResult) : null;
    if (targetFamilies === null) {
      yield* Effect.logWarning('Laya career profile ambiguous; failing open', {
        candidates: toScreen.length,
      });
      return { rejectedKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
    }

    const bankVersion = bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies);
    for (const [index, item] of toScreen.entries()) {
      const result = candidateResults[index];
      if (!result) {
        continue;
      }
      const verdict = evaluateTriage(result, targetFamilies, item.scrubbed, bank, at);
      screenedRows.push({
        organizationId,
        postingKey: item.candidate.postingKey,
        contentHash: item.contentHash,
        profileVersion: career.version,
        decision: verdict.keep ? 'keep' : 'reject',
        score: verdict.score,
        confidence: verdict.confidence,
        screenedAt: at,
      });
      if (verdict.keep) {
        const rawFit = quickFitRowOf(
          organizationId,
          item.candidate.jobId,
          verdict,
          bankVersion,
          at,
        );
        quickFits.set(
          item.candidate.postingKey,
          sanitizeFitForResume(rawFit, allAvoidTermsOf(item.promptAlerts)),
        );
      } else {
        rejectedKeys.add(item.candidate.postingKey);
      }
    }

    return { rejectedKeys, quickFits, screenedRows } satisfies ScreeningOutcome;
  });
}

/**
 * Runs a single-posting Laya career triage pass for `rateNewJobs` when a Found job
 * arrived without a cached quick fit (e.g., manual link or prior fail-open run).
 * Returns `null` when Laya is unavailable or the owner has no profile direction.
 */
export function screenSinglePosting(
  organizationId: string,
  bank: BankRecords,
  preferences: PreferenceLists,
  scrubbedPosting: Pick<JobRow, 'title' | 'department' | 'posting'>,
  at: Date,
) {
  return Effect.gen(function* () {
    const decision = yield* DecisionModel;
    if (!decision.connected) {
      return null;
    }
    const db = yield* Database;
    const profile = yield* profileRecordOf(db, organizationId);
    const career = careerProfileOf(bank, preferences, profile);
    if (career === null) {
      return null;
    }
    const batch = yield* decision
      .decideBatch({
        states: [career.state, postingStateOf(scrubbedPosting)],
        questions: triageQuestions,
      })
      .pipe(Effect.result);
    if (batch._tag === 'Failure') {
      yield* Effect.logWarning('Laya quick rating unavailable', {
        problem: batch.failure.problem,
      });
      return null;
    }
    const [profileResult, postingResult] = batch.success;
    const targetFamilies = profileResult ? targetFamiliesOf(profileResult) : null;
    if (!targetFamilies || !postingResult) {
      return null;
    }
    return evaluateTriage(postingResult, targetFamilies, scrubbedPosting, bank, at);
  });
}
