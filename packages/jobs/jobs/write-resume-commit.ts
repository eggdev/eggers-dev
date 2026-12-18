import { publicBankRecordsOf } from '@repo/bank/contract/public';
import { bankVersionOf } from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import type { FitProblem } from '@repo/jobs/contract/problems';
import { promptAlertLimits } from '@repo/jobs/contract/prompt-rules';
import { generalResumeId } from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import { appendResumeSnapshot } from '@repo/jobs/contract/resume-snapshots';
import { syncJobAlerts } from '@repo/jobs/jobs/job-alerts';
import type { ListingSnapshot } from '@repo/jobs/jobs/job-alerts';
import { findFit } from '@repo/jobs/repo/fits';
import { findJob } from '@repo/jobs/repo/jobs';
import { snapshotDocumentFromDb } from '@repo/jobs/repo/resume-snapshot-doc';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
import type { BankRecords } from '@repo/jobs/service/fit';
import { resumeGuardMismatch, resumeGuardSnapshotOf } from '@repo/jobs/service/prompt-guard';
import type { ResumeProfile } from '@repo/jobs/service/resume';
import { publicProfileOf } from '@repo/profile/contract/checks';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Clock, Effect } from 'effect';

/** The current sources of a resume. Only a job's private resume reads private records. */
export const resumeSourcesOf = (db: DrizzleDatabase, organizationId: string, id: string) =>
  Effect.gen(function* () {
    const records = yield* bankRecordsOf(db, organizationId);
    const bank = id === generalResumeId ? publicBankRecordsOf(records) : records;
    const row = yield* profileRecordOf(db, organizationId);
    const source = row && id === generalResumeId ? publicProfileOf(row) : row;
    const profile = {
      headline: source?.headline ?? '',
      pitch: source?.pitch ?? '',
      howIWork: source?.howIWork ?? '',
    };
    return { bank, profile };
  });

/** The version of the sources of a resume: the bank with its technologies, and the headline and pitch. */
export const versionOf = (records: BankRecords, of: ResumeProfile) =>
  `${bankVersionOf(records.roles, records.projects, records.facts, records.technologies)}|${JSON.stringify([of, records.education, records.certifications])}`;

type JobRow = NonNullable<Effect.Success<ReturnType<typeof findJob>>>;
type FitRow = NonNullable<Effect.Success<ReturnType<typeof findFit>>>;

function verifyGuardAndSync(
  tx: DrizzleDatabase,
  currentJob: JobRow | null,
  currentFit: FitRow | null,
  draft: {
    readonly startGuard: ReturnType<typeof resumeGuardSnapshotOf> | null;
    readonly expectedListing?: ListingSnapshot;
    readonly allowFlagged: boolean;
  },
) {
  return Effect.gen(function* () {
    if (!currentJob) {
      return { guardFailed: false, changes: [] as const };
    }
    const rawGuard = resumeGuardSnapshotOf(currentJob, currentFit);
    const rawMismatch =
      !draft.startGuard || resumeGuardMismatch(draft.startGuard, rawGuard, draft.allowFlagged);
    const overCap = currentJob.promptAlerts.length > promptAlertLimits.alerts;
    if (overCap) {
      return { guardFailed: rawMismatch, changes: [] as const };
    }
    const synced = yield* syncJobAlerts(tx, currentJob, [], draft.expectedListing);
    const syncedGuard = resumeGuardSnapshotOf(synced.job, currentFit);
    const guardFailed =
      rawMismatch ||
      !draft.startGuard ||
      resumeGuardMismatch(draft.startGuard, syncedGuard, draft.allowFlagged);
    return { guardFailed, changes: synced.changes };
  });
}

/** Commits a resume run only if bank sources and job/fit alert guards still match. */
export function commitWriteResult(
  organizationId: string,
  jobId: string,
  key: string,
  draft: {
    readonly problem: FitProblem;
    readonly lines: ReadonlyArray<ResumeLine>;
    readonly bank: BankRecords;
    readonly version: string;
    readonly startGuard: ReturnType<typeof resumeGuardSnapshotOf> | null;
    readonly expectedListing?: ListingSnapshot;
    readonly allowFlagged: boolean;
  },
) {
  const general = jobId === generalResumeId;
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* findResume(tx, organizationId, jobId);
      const currentJob = general ? null : yield* findJob(tx, organizationId, jobId);
      const currentFit = general ? null : yield* findFit(tx, organizationId, jobId);
      if (!current || (!general && !currentJob)) {
        return [];
      }
      const { guardFailed, changes } = yield* verifyGuardAndSync(tx, currentJob, currentFit, draft);
      const latest = yield* resumeSourcesOf(tx, organizationId, jobId);
      const changed = draft.version !== versionOf(latest.bank, latest.profile);
      const failed = draft.problem !== '' || changed || guardFailed;
      const failureProblem: FitProblem = guardFailed ? 'refused' : draft.problem || 'unreadable';
      const now = new Date(yield* Clock.currentTimeMillis);
      const changedLines =
        current.lines.length > 0 && JSON.stringify(current.lines) !== JSON.stringify(draft.lines);
      const snapshots =
        !failed && changedLines
          ? appendResumeSnapshot(current.snapshots, {
              lines: current.lines,
              bankVersion: current.bankVersion,
              reason: 'rewrite',
              savedAt: now.toISOString(),
              document: yield* snapshotDocumentFromDb(tx, organizationId, jobId, current.lines),
            })
          : current.snapshots;
      return [
        ...changes,
        resumeChange(
          yield* saveResume(tx, {
            ...current,
            state: failed ? 'failed' : 'ready',
            problem: failed ? failureProblem : '',
            lines: failed ? current.lines : draft.lines,
            snapshots,
            bankVersion: failed
              ? current.bankVersion
              : bankVersionOf(
                  draft.bank.roles,
                  draft.bank.projects,
                  draft.bank.facts,
                  draft.bank.technologies,
                ),
            updatedAt: now,
          }),
        ),
      ];
    }),
  );
}
