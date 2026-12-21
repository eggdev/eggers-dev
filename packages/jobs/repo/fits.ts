import {
  evidenceStatuses,
  fitDepths,
  fitGrades,
  gapTypes,
  levelVerdicts,
  qualificationKinds,
} from '@repo/jobs/contract/fit-checks';
import type {
  FitChecks,
  FitDuty,
  FitPoint,
  FitQualification,
} from '@repo/jobs/contract/fit-checks';
import { fitStatusId, fitStatusRecord } from '@repo/jobs/contract/fit-jobs';
import type { FitStatus } from '@repo/jobs/contract/fit-jobs';
import { stopKinds } from '@repo/jobs/contract/hard-stops';
import { fitRecord, fitStates, recommendations } from '@repo/jobs/contract/jobs';
import type { Fit } from '@repo/jobs/contract/jobs';
import { holdsPhrase } from '@repo/jobs/contract/preferences';
import { fitProblems } from '@repo/jobs/contract/problems';
import { sourceIds } from '@repo/jobs/contract/sources';
import { countDeepAttemptsSince } from '@repo/jobs/repo/deep-attempts';
import { findPreferences } from '@repo/jobs/repo/jobs';
import { jobsFitStatus, jobsFits, jobsJobs } from '@repo/jobs/repo/schema';
import type { FitRow, FitStatusRow, JobRow } from '@repo/jobs/repo/schema';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import { inJson } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import {
  and,
  desc,
  eq,
  getTableName,
  gte,
  isNotNull,
  isNull,
  lte,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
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

/** The qualifications and the duties of a row, which keeps them in one column. */
export function pointsOfRow(
  row: Pick<FitRow, 'qualifications'>,
): Pick<FitChecks, 'qualifications' | 'duties'> {
  const qualifications: Array<FitQualification> = [];
  const duties: Array<FitDuty> = [];
  for (const item of row.qualifications) {
    const point = {
      text: item.text,
      status: oneOf(evidenceStatuses, item.status),
      factIds: [...item.factIds],
    };
    if (item.kind === 'duty') {
      duties.push(point);
    } else {
      qualifications.push({ ...point, kind: oneOf(qualificationKinds, item.kind) });
    }
  }
  return { qualifications, duties };
}

/** The checks as a row keeps them: the duties join the qualifications in one column. */
export function storedChecks<Checks extends FitChecks>(
  checks: Checks,
): Omit<Checks, 'duties' | 'qualifications'> & {
  readonly qualifications: ReadonlyArray<FitPoint>;
} {
  const { duties, qualifications, ...rest } = checks;
  return {
    ...rest,
    qualifications: [
      ...qualifications,
      ...duties.map((duty): FitPoint => ({ ...duty, kind: 'duty' })),
    ],
  };
}

export function fitToRecord(row: FitRow): Fit {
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
    ...pointsOfRow(row),
    skills: row.skills.map((skill) => ({
      name: skill.name,
      status: oneOf(evidenceStatuses, skill.status),
      factIds: [...skill.factIds],
      projectIds: [...skill.projectIds],
    })),
    level: oneOf(['', ...levelVerdicts] as const, row.level),
    gapTypes: row.gapTypes.map((type) => oneOf(gapTypes, type)),
    roleProblem: row.roleProblem,
    hiringContext: row.hiringContext,
    depth: oneOf(fitDepths, row.depth),
    confidence: row.confidence,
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
export function saveFit(
  db: DrizzleDatabase,
  row: Omit<FitRow, 'roleProblem' | 'hiringContext'> &
    Partial<Pick<FitRow, 'roleProblem' | 'hiringContext'>>,
) {
  const normalized: FitRow = { roleProblem: '', hiringContext: '', ...row };
  const { id: _id, organizationId: _organizationId, ...fields } = normalized;
  return db
    .insert(jobsFits)
    .values(normalized)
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

/** The sources whose jobs a rating of found jobs takes: the pull and the three discovery sources. */
const foundSources = ['pull', ...sourceIds];

const day = 24 * 60 * 60 * 1000;

/** How well a title matches the title words: each word it holds counts its own words. */
export function titleMatchOf(title: string, titleWords: ReadonlyArray<string>): number {
  return titleWords
    .filter((word) => holdsPhrase(title, word))
    .reduce((sum, word) => sum + word.trim().split(/\s+/u).length, 0);
}

/** A found job as the queue of ratings orders it. */
export type Queued = {
  readonly id: string;
  readonly title: string;
  readonly postedAt: Date | null;
  readonly foundAt: Date;
};

/**
 * The order of the ratings: the freshest day first, by the board's own time
 * of the posting or else the time it was found; within a day, the best
 * title match first; then the newest.
 */
export function ratingOrder(jobs: ReadonlyArray<Queued>, titleWords: ReadonlyArray<string>) {
  const timeOf = (job: Queued) => (job.postedAt ?? job.foundAt).getTime();
  return jobs.toSorted(
    (a, b) =>
      Math.floor(timeOf(b) / day) - Math.floor(timeOf(a) / day) ||
      titleMatchOf(b.title, titleWords) - titleMatchOf(a.title, titleWords) ||
      timeOf(b) - timeOf(a) ||
      a.id.localeCompare(b.id),
  );
}

/** How many found jobs the queue reads to choose from: more than one run rates. */
const queueWindow = 200;

/**
 * The found jobs, of the pull, the catalog, Hacker News or X, found at or
 * after `since`, that have posting text or stored stealth alerts and no fit
 * rating yet, optionally filtered by `keep` before taking at most `limit`
 * of them in the order of `ratingOrder`.
 */
export function unratedFoundJobs(
  db: DrizzleDatabase,
  organizationId: string,
  since: Date,
  limit: number,
  keep?: (job: Pick<JobRow, 'title' | 'company' | 'posting' | 'promptAlerts'>) => boolean,
) {
  return Effect.gen(function* () {
    const preferences = yield* findPreferences(db, organizationId);
    const query = db
      .select({
        id: jobsJobs.id,
        title: jobsJobs.title,
        company: jobsJobs.company,
        posting: jobsJobs.posting,
        promptAlerts: jobsJobs.promptAlerts,
        postedAt: jobsJobs.postedAt,
        foundAt: jobsJobs.foundAt,
      })
      .from(jobsJobs)
      .where(
        and(
          eq(jobsJobs.organizationId, organizationId),
          inJson(jobsJobs.source, foundSources),
          gte(jobsJobs.foundAt, since),
          sql`(${jobsJobs.posting} <> '' OR ${jobsJobs.promptAlerts} <> '[]')`,
          notExists(
            db
              .select({ id: jobsFits.id })
              .from(jobsFits)
              .where(
                and(eq(jobsFits.organizationId, organizationId), eq(jobsFits.id, jobsJobs.id)),
              ),
          ),
        ),
      )
      .orderBy(desc(sql`coalesce(${jobsJobs.postedAt}, ${jobsJobs.foundAt})`), jobsJobs.id);
    const rows = yield* keep ? query : query.limit(queueWindow);
    const eligible = keep ? rows.filter(keep) : rows;
    return ratingOrder(eligible, preferences?.titleWords ?? [])
      .slice(0, limit)
      .map((row) => row.id);
  });
}

/**
 * How many deep ratings of an organization were asked for at or after `since`:
 * the deep fits whose `requested_at` is that late. Hard-stop rejections and
 * quick Laya screens do not count toward the daily deep-analysis cap.
 */
export function ratingsSince(db: DrizzleDatabase, organizationId: string, since: Date) {
  return countDeepAttemptsSince(db, organizationId, since);
}

/**
 * Quick-screened found jobs whose preliminary verdict is `Apply`, found at or
 * after `since`, with no hard stop, ordered like `unratedFoundJobs` for
 * automatic escalation to deep analysis (including timed-out interrupted claims).
 */
export function escalatableFoundJobs(
  db: DrizzleDatabase,
  organizationId: string,
  since: Date,
  limit: number,
  staleBefore: Date = new Date(0),
) {
  return Effect.gen(function* () {
    const preferences = yield* findPreferences(db, organizationId);
    const rows = yield* db
      .select({
        id: jobsJobs.id,
        title: jobsJobs.title,
        postedAt: jobsJobs.postedAt,
        foundAt: jobsJobs.foundAt,
      })
      .from(jobsJobs)
      .innerJoin(
        jobsFits,
        and(eq(jobsFits.organizationId, jobsJobs.organizationId), eq(jobsFits.id, jobsJobs.id)),
      )
      .where(
        and(
          eq(jobsJobs.organizationId, organizationId),
          inJson(jobsJobs.source, foundSources),
          gte(jobsJobs.foundAt, since),
          sql`(${jobsJobs.posting} <> '' OR ${jobsJobs.promptAlerts} <> '[]')`,
          eq(jobsFits.depth, 'quick'),
          eq(jobsFits.recommendation, 'Apply'),
          sql`${jobsFits.stops} = '[]'`,
          isNotNull(jobsFits.ratedAt),
          or(
            and(eq(jobsFits.state, 'rated'), isNull(jobsFits.deepRequestedAt)),
            and(eq(jobsFits.state, 'rating'), lte(jobsFits.requestedAt, staleBefore)),
          ),
        ),
      )
      .orderBy(desc(sql`coalesce(${jobsJobs.postedAt}, ${jobsJobs.foundAt})`), jobsJobs.id)
      .limit(queueWindow);
    return ratingOrder(rows, preferences?.titleWords ?? [])
      .slice(0, limit)
      .map((row) => row.id);
  });
}

/** Found jobs whose fit row currently sits in `'rating'` for retry recovery. */
export function inFlightFoundJobs(db: DrizzleDatabase, organizationId: string, since: Date) {
  return db
    .select({ id: jobsJobs.id, depth: jobsFits.depth, ratedAt: jobsFits.ratedAt })
    .from(jobsJobs)
    .innerJoin(
      jobsFits,
      and(eq(jobsFits.organizationId, jobsJobs.organizationId), eq(jobsFits.id, jobsJobs.id)),
    )
    .where(
      and(
        eq(jobsJobs.organizationId, organizationId),
        inJson(jobsJobs.source, foundSources),
        gte(jobsJobs.foundAt, since),
        eq(jobsFits.state, 'rating'),
      ),
    );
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
