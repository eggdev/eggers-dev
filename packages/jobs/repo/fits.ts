import {
  evidenceStatuses,
  fitGrades,
  gapTypes,
  levelVerdicts,
  qualificationKinds,
} from '@repo/jobs/contract/fit-checks';
import { stopKinds } from '@repo/jobs/contract/hard-stops';
import {
  fitRecord,
  fitStates,
  fitStatusId,
  fitStatusRecord,
  recommendations,
} from '@repo/jobs/contract/jobs';
import type { Fit, FitStatus } from '@repo/jobs/contract/jobs';
import { fitProblems } from '@repo/jobs/contract/problems';
import { jobsFitStatus, jobsFits, jobsJobs } from '@repo/jobs/repo/schema';
import type { FitRow, FitStatusRow } from '@repo/jobs/repo/schema';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, count, desc, eq, getTableName, gte, ne, notExists, sql } from 'drizzle-orm';
import { Effect } from 'effect';

/*
 * The rows of the fit ratings and of the model status, and the records and
 * changes that leave the server. Only the server writes them.
 */

/** A stored text as one of the values of its field, or the first value when it is none of them. */
function oneOf<const Values extends ReadonlyArray<string>>(
  values: Values,
  value: string,
): Values[number] {
  return values.find((item) => item === value) ?? values[0];
}

const iso = (date: Date | null) => (date ? date.toISOString() : '');
const first = <A>(rows: ReadonlyArray<A>) => rows[0];

function fitToRecord(row: FitRow): Fit {
  return {
    id: row.id,
    state: oneOf(fitStates, row.state),
    problem: oneOf(fitProblems, row.problem),
    score: row.score,
    recommendation: oneOf(['', ...recommendations] as const, row.recommendation),
    summary: row.summary,
    strengths: row.strengths.map((strength) => ({
      text: strength.text,
      factIds: [...strength.factIds],
    })),
    gaps: row.gaps,
    technologies: row.technologies.map((technology) => ({
      key: technology.key,
      name: technology.name,
      count: technology.count,
      projectIds: [...technology.projectIds],
    })),
    stops: row.stops.map((stop) => ({ kind: oneOf(stopKinds, stop.kind), text: stop.text })),
    grade: oneOf(['', ...fitGrades] as const, row.grade),
    qualifications: row.qualifications.map((item) => ({
      kind: oneOf(qualificationKinds, item.kind),
      text: item.text,
      status: oneOf(evidenceStatuses, item.status),
      factIds: [...item.factIds],
    })),
    skills: row.skills.map((skill) => ({
      name: skill.name,
      status: oneOf(evidenceStatuses, skill.status),
      factIds: [...skill.factIds],
      projectIds: [...skill.projectIds],
    })),
    level: oneOf(['', ...levelVerdicts] as const, row.level),
    gapTypes: row.gapTypes.map((type) => oneOf(gapTypes, type)),
    bankVersion: row.bankVersion,
    requestedAt: row.requestedAt.toISOString(),
    ratedAt: iso(row.ratedAt),
  };
}

function fitStatusToRecord(row: FitStatusRow): FitStatus {
  return { id: row.id, connected: row.connected, checkedAt: row.checkedAt.toISOString() };
}

export const fitChange = (row: FitRow) =>
  upsertChange(fitRecord, fitToRecord(row), { organizationId: row.organizationId });
export const fitRemoval = (row: FitRow) =>
  deleteChange(fitRecord, fitToRecord(row), { organizationId: row.organizationId });
export const fitStatusChange = (row: FitStatusRow) =>
  upsertChange(fitStatusRecord, fitStatusToRecord(row), { organizationId: row.organizationId });

/** The fit rating of one job, if it has one. */
export function findFit(db: DrizzleDatabase, organizationId: string, jobId: string) {
  return db
    .select()
    .from(jobsFits)
    .where(and(eq(jobsFits.organizationId, organizationId), eq(jobsFits.id, jobId)))
    .pipe(Effect.map(first));
}

/** Writes a whole fit rating: it inserts the row, or replaces each field. */
export function saveFit(db: DrizzleDatabase, row: FitRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsFits)
    .values(row)
    .onConflictDoUpdate({ target: [jobsFits.organizationId, jobsFits.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsFits))));
}

/** Deletes the fit rating of one job, and returns the row it deleted, if there was one. */
export function deleteFitRow(db: DrizzleDatabase, organizationId: string, jobId: string) {
  return db
    .delete(jobsFits)
    .where(and(eq(jobsFits.organizationId, organizationId), eq(jobsFits.id, jobId)))
    .returning();
}

/**
 * The newest pulled jobs found at or after `since` that have posting text
 * and no fit rating yet, newest first, at most `limit` of them.
 */
export function unratedPulledJobs(
  db: DrizzleDatabase,
  organizationId: string,
  since: Date,
  limit: number,
) {
  return db
    .select({ id: jobsJobs.id })
    .from(jobsJobs)
    .where(
      and(
        eq(jobsJobs.organizationId, organizationId),
        eq(jobsJobs.source, 'pull'),
        gte(jobsJobs.foundAt, since),
        ne(jobsJobs.posting, ''),
        notExists(
          db
            .select({ id: jobsFits.id })
            .from(jobsFits)
            .where(and(eq(jobsFits.organizationId, organizationId), eq(jobsFits.id, jobsJobs.id))),
        ),
      ),
    )
    .orderBy(desc(jobsJobs.foundAt), jobsJobs.id)
    .limit(limit)
    .pipe(Effect.map((rows) => rows.map((row) => row.id)));
}

/**
 * How many ratings of an organization were asked for at or after `since`:
 * the fits whose `requested_at` is that late. A fit that a hard stop ended
 * called no model, so it does not count. The automatic ratings read it to
 * stay under their daily cap.
 */
export function ratingsSince(db: DrizzleDatabase, organizationId: string, since: Date) {
  return db
    .select({ count: count() })
    .from(jobsFits)
    .where(
      and(
        eq(jobsFits.organizationId, organizationId),
        gte(jobsFits.requestedAt, since),
        sql`${jobsFits.stops} = '[]'`,
      ),
    )
    .pipe(Effect.map((rows) => rows[0]?.count ?? 0));
}

/** Each organization that holds at least one job. The check of the model writes their status. */
export function organizationsWithJobs(db: DrizzleDatabase) {
  return db
    .selectDistinct({ organizationId: jobsJobs.organizationId })
    .from(jobsJobs)
    .pipe(Effect.map((rows) => rows.map((row) => row.organizationId)));
}

export function findFitStatus(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsFitStatus)
    .where(and(eq(jobsFitStatus.organizationId, organizationId), eq(jobsFitStatus.id, fitStatusId)))
    .pipe(Effect.map(first));
}

/** Writes the model status of an organization: it inserts the row, or replaces each field. */
export function saveFitStatus(db: DrizzleDatabase, row: FitStatusRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsFitStatus)
    .values(row)
    .onConflictDoUpdate({ target: [jobsFitStatus.organizationId, jobsFitStatus.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsFitStatus))));
}

/** Every fit rating of an organization, as records. A test reads it. */
export function readFits(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsFits)
    .where(eq(jobsFits.organizationId, organizationId))
    .pipe(Effect.map((rows) => rows.map(fitToRecord)));
}
