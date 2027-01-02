import * as Public from '@repo/bank/contract/public';
import * as Tree from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLine, ResumeSnapshotReason } from '@repo/jobs/contract/resume';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import type { ResumeSources } from '@repo/jobs/contract/resume-document';
import * as ResumeSkills from '@repo/jobs/contract/resume-skills';
import * as ResumeSnapshots from '@repo/jobs/contract/resume-snapshots';
import * as Fits from '@repo/jobs/repo/fits';
import * as Resumes from '@repo/jobs/repo/resumes';
import type { ResumeRow } from '@repo/jobs/repo/rows-fits';
import * as Checks from '@repo/profile/contract/checks';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * Materializes a self-contained historical `ResumeDocument` from the database at
 * snapshot time so later edits to bank facts or profile fields never alter saved snapshots.
 */
export function snapshotDocumentFromDb(
  db: SqlDatabase,
  organizationId: string,
  resumeId: string,
  lines: ReadonlyArray<ResumeLine>,
) {
  return Effect.gen(function* () {
    const general = resumeId === Resume.generalResumeId;
    const [records, row, fit] = yield* Effect.all([
      bankRecordsOf(db, organizationId),
      profileRecordOf(db, organizationId),
      general ? Effect.succeed(null) : Fits.findFit(db, organizationId, resumeId),
    ]);
    const bank = general ? Public.publicBankRecordsOf(records) : records;
    const profile = row && general ? Checks.publicProfileOf(row) : (row ?? undefined);
    const sources: ResumeSources = {
      tree: Tree.groupByRole(bank.roles, bank.projects, bank.facts),
      technologies: bank.technologies,
      profile,
      credentials: {
        education: bank.education ?? [],
        certifications: bank.certifications ?? [],
      },
    };
    const sections = ResumeDocument.resumeSections(
      lines.filter((line) => !line.refused),
      sources,
    );
    const postingSkillKeys = (fit?.technologies ?? []).map((tech) => tech.key);
    return ResumeDocument.resumeDocumentOf(
      sources.profile,
      sections,
      ResumeSkills.skillsOf(sections, sources, postingSkillKeys),
      sources.credentials,
    );
  });
}

/** Appends and persists a materialized resume snapshot if it differs from the latest snapshot. */
export function saveResumeSnapshotChange(
  db: SqlDatabase,
  organizationId: string,
  resumeId: string,
  current: ResumeRow,
  reason: ResumeSnapshotReason,
  now: Date,
) {
  return Effect.gen(function* () {
    const document = yield* snapshotDocumentFromDb(db, organizationId, resumeId, current.lines);
    const snapshots = ResumeSnapshots.appendResumeSnapshot(current.snapshots, {
      lines: current.lines,
      bankVersion: current.bankVersion,
      reason,
      savedAt: now.toISOString(),
      document,
    });
    if (JSON.stringify(snapshots) === JSON.stringify(current.snapshots)) {
      return [];
    }
    return [
      Resumes.resumeChange(
        yield* Resumes.saveResume(db, {
          ...current,
          snapshots,
          updatedAt:
            current.state === 'writing' || Resumes.hasPendingLineEdit(current)
              ? current.updatedAt
              : Resumes.nextEditVersion(current, now.getTime()),
        }),
      ),
    ];
  });
}
