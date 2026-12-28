import * as InterviewPrepModule from '@repo/jobs/contract/interview-prep';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import * as Problems from '@repo/jobs/contract/problems';
import * as Rows from '@repo/jobs/repo/rows-boards';
import type { InterviewPrepRow } from '@repo/jobs/repo/rows-boards';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import type * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export function interviewPrepToRecord(row: InterviewPrepRow): InterviewPrep {
  return {
    id: row.id,
    state: Sql.oneOf(['writing', 'ready', 'failed'] as const, row.state),
    problem: Sql.oneOf(Problems.fitProblems, row.problem),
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
    questionsToAsk: row.questionsToAsk.map((item) => ({
      question: item.question,
      why: item.why,
    })),
    hiringManagerNote: row.hiringManagerNote,
    hiringManagerFactIds: [...row.hiringManagerFactIds],
    bankVersion: row.bankVersion,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const interviewPrepChange = (row: InterviewPrepRow) =>
  Change.upsertChange(InterviewPrepModule.interviewPrepRecord, interviewPrepToRecord(row), {
    organizationId: row.organizationId,
  });

export const interviewPrepRemoval = (row: InterviewPrepRow) =>
  Change.deleteChange(InterviewPrepModule.interviewPrepRecord, interviewPrepToRecord(row), {
    organizationId: row.organizationId,
  });

export function findInterviewPrep(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return Sql.rows(
    db,
    Rows.decodeInterviewPrepRow,
    `SELECT * FROM jobs_interview_prep WHERE organization_id = ? AND id = ?`,
    [organizationId, id],
  ).pipe(Effect.map((rows) => rows[0]));
}

export function readInterviewPreps(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeInterviewPrepRow,
    'SELECT * FROM jobs_interview_prep WHERE organization_id = ?',
    [organizationId],
  ).pipe(Effect.map((rows) => rows.map(interviewPrepToRecord)));
}

export function saveInterviewPrep(db: SyncDb.SqlDatabase, row: InterviewPrepRow) {
  return Sql.upsert(
    db,
    'jobs_interview_prep',
    Rows.decodeInterviewPrepRow,
    Rows.encodeInterviewPrepRow(row),
  ).pipe(Effect.flatMap(storedRow('jobs_interview_prep')));
}

export function deleteInterviewPrep(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return Sql.rows(
    db,
    Rows.decodeInterviewPrepRow,
    `DELETE FROM jobs_interview_prep WHERE organization_id = ? AND id = ? RETURNING *`,
    [organizationId, id],
  );
}
