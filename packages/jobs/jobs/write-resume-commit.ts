import * as Public from '@repo/bank/contract/public';
import * as Tree from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import type { FitProblem } from '@repo/jobs/contract/problems';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import * as ResumeSnapshots from '@repo/jobs/contract/resume-snapshots';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import type { ListingSnapshot } from '@repo/jobs/jobs/job-alerts';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as ResumeSnapshotDoc from '@repo/jobs/repo/resume-snapshot-doc';
import * as Resumes from '@repo/jobs/repo/resumes';
import type { ResumeRow } from '@repo/jobs/repo/rows-fits';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as PromptGuard from '@repo/jobs/service/prompt-guard';
import * as Publication from '@repo/jobs/service/publication.server';
import type { ResumeProfile } from '@repo/jobs/service/resume';
import * as Checks from '@repo/profile/contract/checks';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Clock, Effect } from 'effect';

/** The current sources of a resume. Only a job's private resume reads private records. */
export const resumeSourcesOf = (db: SqlDatabase, organizationId: string, id: string) =>
  Effect.gen(function* () {
    const records = yield* bankRecordsOf(db, organizationId);
    const bank = id === Resume.generalResumeId ? Public.publicBankRecordsOf(records) : records;
    const row = yield* profileRecordOf(db, organizationId);
    const source = row && id === Resume.generalResumeId ? Checks.publicProfileOf(row) : row;
    const profile = {
      headline: source?.headline ?? '',
      pitch: source?.pitch ?? '',
      howIWork: source?.howIWork ?? '',
    };
    return {
      bank,
      profile,
      fullProfile: source ?? undefined,
      voice: source && 'voice' in source ? source.voice : '',
    };
  });

type RenderedContact = {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  readonly place: string;
  readonly links: ReadonlyArray<{ readonly label: string; readonly url: string }>;
};

/** The version of the sources of a resume: the bank with its technologies, profile text, and rendered contact fields. */
export const versionOf = (
  records: BankRecords,
  of: ResumeProfile,
  contact: RenderedContact | undefined,
  voice = '',
) =>
  `${Tree.bankVersionOf(records.roles, records.projects, records.facts, records.technologies)}|${JSON.stringify(
    [
      of,
      records.education,
      records.certifications,
      contact ? [contact.name, contact.email, contact.phone, contact.place, contact.links] : null,
      voice,
    ],
  )}`;

type JobRow = NonNullable<Effect.Success<ReturnType<typeof Jobs.findJob>>>;
type FitRow = NonNullable<Effect.Success<ReturnType<typeof Fits.findFit>>>;

export function verifyGuardAndSync(
  tx: SqlDatabase,
  currentJob: JobRow | null,
  currentFit: FitRow | null,
  draft: {
    readonly startGuard: ReturnType<typeof PromptGuard.resumeGuardSnapshotOf> | null;
    readonly expectedListing?: ListingSnapshot | undefined;
    readonly allowFlagged: boolean;
    readonly requireRatedFit?: boolean;
  },
) {
  return Effect.gen(function* () {
    if (!currentJob) {
      return { guardFailed: false, changes: [] as const };
    }
    const guardOpts =
      draft.requireRatedFit === undefined ? undefined : { requireRatedFit: draft.requireRatedFit };
    const rawGuard = PromptGuard.resumeGuardSnapshotOf(currentJob, currentFit);
    const rawMismatch =
      !draft.startGuard ||
      PromptGuard.resumeGuardMismatch(draft.startGuard, rawGuard, draft.allowFlagged, guardOpts);
    const overCap = currentJob.promptAlerts.length > PromptRules.promptAlertLimits.alerts;
    if (overCap) {
      return { guardFailed: rawMismatch, changes: [] as const };
    }
    const synced = yield* JobAlerts.syncJobAlerts(
      tx,
      currentJob,
      [],
      draft.expectedListing,
      currentFit,
    );
    const syncedGuard = PromptGuard.resumeGuardSnapshotOf(synced.job, currentFit);
    const guardFailed =
      rawMismatch ||
      !draft.startGuard ||
      PromptGuard.resumeGuardMismatch(draft.startGuard, syncedGuard, draft.allowFlagged, guardOpts);
    return { guardFailed, changes: synced.changes };
  });
}

function snapshotsBeforeRewrite(
  db: SqlDatabase,
  current: ResumeRow,
  lines: ReadonlyArray<ResumeLine>,
  now: Date,
) {
  return Effect.gen(function* () {
    if (current.lines.length === 0 || JSON.stringify(current.lines) === JSON.stringify(lines)) {
      return current.snapshots;
    }
    return ResumeSnapshots.appendResumeSnapshot(current.snapshots, {
      lines: current.lines,
      bankVersion: current.bankVersion,
      reason: 'rewrite',
      savedAt: now.toISOString(),
      document: yield* ResumeSnapshotDoc.snapshotDocumentFromDb(
        db,
        current.organizationId,
        current.id,
        current.lines,
      ),
    });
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
    readonly writeStartedAt: Date;
    readonly version: string;
    readonly startGuard: ReturnType<typeof PromptGuard.resumeGuardSnapshotOf> | null;
    readonly expectedListing?: ListingSnapshot | undefined;
    readonly allowFlagged: boolean;
  },
) {
  const general = jobId === Resume.generalResumeId;
  return Publication.commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* Resumes.findResume(tx, organizationId, jobId);
      const currentJob = general ? null : yield* Jobs.findJob(tx, organizationId, jobId);
      const currentFit = general ? null : yield* Fits.findFit(tx, organizationId, jobId);
      if (
        current?.state !== 'writing' ||
        current.updatedAt.getTime() !== draft.writeStartedAt.getTime() ||
        (!general && !currentJob)
      ) {
        return [];
      }
      const { guardFailed, changes } = yield* verifyGuardAndSync(
        tx,
        currentJob ?? null,
        currentFit ?? null,
        draft,
      );
      const latest = yield* resumeSourcesOf(tx, organizationId, jobId);
      const changed =
        draft.version !== versionOf(latest.bank, latest.profile, latest.fullProfile, latest.voice);
      const failed = draft.problem !== '' || changed || guardFailed;
      const failureProblem: FitProblem = guardFailed ? 'refused' : draft.problem || 'unreadable';
      const now = Resumes.nextEditVersion(current, yield* Clock.currentTimeMillis);
      const lines = failed ? current.lines : draft.lines;
      const snapshots = yield* snapshotsBeforeRewrite(tx, current, lines, now);
      return [
        ...changes,
        Resumes.resumeChange(
          yield* Resumes.saveResume(tx, {
            ...current,
            state: failed ? 'failed' : 'ready',
            problem: failed ? failureProblem : '',
            lines,
            snapshots,
            bankVersion: failed
              ? current.bankVersion
              : Tree.bankVersionOf(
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
