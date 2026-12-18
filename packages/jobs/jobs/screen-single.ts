import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import type { JobRow } from '@repo/jobs/repo/schema';
import type { BankRecords } from '@repo/jobs/service/fit';
import {
  careerProfileOf,
  evaluateTriage,
  postingStateOf,
  targetFamiliesOf,
  triageMaxLen,
  triageQuestions,
} from '@repo/jobs/service/triage';
import { DecisionModel } from '@repo/model/service/decision-model';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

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
        maxLen: triageMaxLen,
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
    return evaluateTriage(postingResult, targetFamilies, scrubbedPosting, bank, at, preferences);
  });
}
