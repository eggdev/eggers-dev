import { interviewPrepRecord } from '@repo/jobs/contract/interview-prep';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import { fitProblems } from '@repo/jobs/contract/problems';
import { jobsInterviewPrep } from '@repo/jobs/repo/career-schema';
import type { InterviewPrepRow } from '@repo/jobs/repo/career-schema';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
import { Effect } from 'effect';

function oneOf<const Values extends ReadonlyArray<string>>(
  values: Values,
  value: string,
): Values[number] {
  return values.find((item) => item === value) ?? values[0];
}

export function interviewPrepToRecord(row: InterviewPrepRow): InterviewPrep {
  return {
    id: row.id,
    state: oneOf(['writing', 'ready', 'failed'] as const, row.state),
    problem: oneOf(fitProblems, row.problem),
    roleProblems: row.roleProblems.map((item) => ({
      problem: item.problem,
      evidence: item.evidence,
    })),
    questions: row.questions.map((item) => ({
      question: item.question,
      answer: item.answer,
      factIds: [...item.factIds],
      gap: item.gap ?? '',
      ...(item.basis ? { basis: item.basis } : {}),
    })),
    hiringManagerNote: row.hiringManagerNote,
    hiringManagerFactIds: [...row.hiringManagerFactIds],
    bankVersion: row.bankVersion,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const interviewPrepChange = (row: InterviewPrepRow) =>
  upsertChange(interviewPrepRecord, interviewPrepToRecord(row), {
    organizationId: row.organizationId,
  });

export const interviewPrepRemoval = (row: InterviewPrepRow) =>
  deleteChange(interviewPrepRecord, interviewPrepToRecord(row), {
    organizationId: row.organizationId,
  });

export function findInterviewPrep(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(jobsInterviewPrep)
    .where(and(eq(jobsInterviewPrep.organizationId, organizationId), eq(jobsInterviewPrep.id, id)))
    .pipe(Effect.map((rows) => rows[0]));
}

export function readInterviewPreps(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsInterviewPrep)
    .where(eq(jobsInterviewPrep.organizationId, organizationId))
    .pipe(Effect.map((rows) => rows.map(interviewPrepToRecord)));
}

export function saveInterviewPrep(db: DrizzleDatabase, row: InterviewPrepRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsInterviewPrep)
    .values(row)
    .onConflictDoUpdate({
      target: [jobsInterviewPrep.organizationId, jobsInterviewPrep.id],
      set: fields,
    })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsInterviewPrep))));
}

export function deleteInterviewPrep(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .delete(jobsInterviewPrep)
    .where(and(eq(jobsInterviewPrep.organizationId, organizationId), eq(jobsInterviewPrep.id, id)))
    .returning();
}
