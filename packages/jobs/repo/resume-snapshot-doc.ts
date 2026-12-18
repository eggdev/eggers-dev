import { publicBankRecordsOf } from '@repo/bank/contract/public';
import { bankTree } from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { generalResumeId } from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import { resumeDocumentOf, resumeSections } from '@repo/jobs/contract/resume-document';
import type { ResumeSources } from '@repo/jobs/contract/resume-document';
import { skillsOf } from '@repo/jobs/contract/resume-skills';
import { findFit } from '@repo/jobs/repo/fits';
import { publicProfileOf } from '@repo/profile/contract/checks';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * Materializes a self-contained historical `ResumeDocument` from the database at
 * snapshot time so later edits to bank facts or profile fields never alter saved snapshots.
 */
export function snapshotDocumentFromDb(
  db: DrizzleDatabase,
  organizationId: string,
  resumeId: string,
  lines: ReadonlyArray<ResumeLine>,
) {
  return Effect.gen(function* () {
    const general = resumeId === generalResumeId;
    const [records, row, fit] = yield* Effect.all([
      bankRecordsOf(db, organizationId),
      profileRecordOf(db, organizationId),
      general ? Effect.succeed(null) : findFit(db, organizationId, resumeId),
    ]);
    const bank = general ? publicBankRecordsOf(records) : records;
    const profile = row && general ? publicProfileOf(row) : (row ?? undefined);
    const sources: ResumeSources = {
      tree: bankTree(bank.roles, bank.projects, bank.facts),
      technologies: bank.technologies,
      profile,
      credentials: {
        education: bank.education ?? [],
        certifications: bank.certifications ?? [],
      },
    };
    const sections = resumeSections(
      lines.filter((line) => !line.refused),
      sources,
    );
    const postingSkillKeys = (fit?.technologies ?? []).map((tech) => tech.key);
    return resumeDocumentOf(
      sources.profile,
      sections,
      skillsOf(sections, sources, postingSkillKeys),
      sources.credentials,
    );
  });
}
