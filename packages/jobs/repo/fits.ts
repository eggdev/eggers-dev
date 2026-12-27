import * as FitChecksModule from '@repo/jobs/contract/fit-checks';
import type {
  FitChecks,
  FitDuty,
  FitPoint,
  FitQualification,
} from '@repo/jobs/contract/fit-checks';
import * as FitJobs from '@repo/jobs/contract/fit-jobs';
import type { FitStatus } from '@repo/jobs/contract/fit-jobs';
import * as HardStops from '@repo/jobs/contract/hard-stops';
import * as Jobs from '@repo/jobs/contract/jobs';
import type { Fit } from '@repo/jobs/contract/jobs';
import * as Places from '@repo/jobs/contract/places';
import * as Problems from '@repo/jobs/contract/problems';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as Sources from '@repo/jobs/contract/sources';
import * as DeepAttempts from '@repo/jobs/repo/deep-attempts';
import * as JobsModule from '@repo/jobs/repo/jobs';
import * as Rows from '@repo/jobs/repo/rows-fits';
import type { FitRow, FitStatusRow } from '@repo/jobs/repo/rows-fits';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

/*
 * The rows of the fit ratings and of the model status, and the records and
 * changes that leave the server. Only the server writes them.
 */

const iso = (date: Date | null) => (date ? date.toISOString() : '');
const first = <A>(rows: ReadonlyArray<A>) => rows[0];

/** The qualifications and the duties of a row, which keeps them in one column. */
export function pointsOfRow(
  row: Pick<FitRow, 'qualifications'>,
): Pick<FitChecks, 'qualifications' | 'duties'> {
  const qualifications: FitQualification[] = [];
  const duties: FitDuty[] = [];
  for (const item of row.qualifications) {
    const point = {
      text: item.text,
      status: Sql.oneOf(FitChecksModule.evidenceStatuses, item.status),
      factIds: [...item.factIds],
    };
    if (item.kind === 'duty') {
      duties.push(point);
    } else {
      qualifications.push({
        ...point,
        kind: Sql.oneOf(FitChecksModule.qualificationKinds, item.kind),
      });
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
    state: Sql.oneOf(Jobs.fitStates, row.state),
    problem: Sql.oneOf(Problems.fitProblems, row.problem),
    score: row.score,
    recommendation: Sql.oneOf(['', ...Jobs.recommendations] as const, row.recommendation),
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
    stops: row.stops.map((stop) => ({
      kind: Sql.oneOf(HardStops.stopKinds, stop.kind),
      text: stop.text,
    })),
    grade: Sql.oneOf(['', ...FitChecksModule.fitGrades] as const, row.grade),
    ...pointsOfRow(row),
    skills: row.skills.map((skill) => ({
      name: skill.name,
      status: Sql.oneOf(FitChecksModule.evidenceStatuses, skill.status),
      factIds: [...skill.factIds],
      projectIds: [...skill.projectIds],
    })),
    level: Sql.oneOf(['', ...FitChecksModule.levelVerdicts] as const, row.level),
    gapTypes: row.gapTypes.map((type) => Sql.oneOf(FitChecksModule.gapTypes, type)),
    roleProblem: row.roleProblem,
    hiringContext: row.hiringContext,
    depth: Sql.oneOf(FitChecksModule.fitDepths, row.depth),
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
  Change.upsertChange(Jobs.fitRecord, fitToRecord(row), { organizationId: row.organizationId });
export const fitRemoval = (row: FitRow) =>
  Change.deleteChange(Jobs.fitRecord, fitToRecord(row), { organizationId: row.organizationId });
export const fitStatusChange = (row: FitStatusRow) =>
  Change.upsertChange(FitJobs.fitStatusRecord, fitStatusToRecord(row), {
    organizationId: row.organizationId,
  });

/** The fit rating of one job, if it has one. */
export function findFit(db: SyncDb.SqlDatabase, organizationId: string, jobId: string) {
  return Sql.rows(
    db,
    Rows.decodeFitRow,
    `SELECT * FROM jobs_fits WHERE organization_id = ? AND id = ?`,
    [organizationId, jobId],
  ).pipe(Effect.map(first));
}

/** Batch-reads fit ratings for the given job IDs using one JSON parameter. */
export function fitsByIds(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  ids: ReadonlyArray<string>,
): Effect.Effect<ReadonlyMap<string, FitRow>, unknown> {
  if (ids.length === 0) {
    return Effect.succeed(new Map<string, FitRow>());
  }
  return Sql.rows(
    db,
    Rows.decodeFitRow,
    `SELECT * FROM jobs_fits WHERE organization_id = ? AND id IN (SELECT value FROM json_each(?))`,
    [organizationId, SyncDb.jsonListParam(ids)],
  ).pipe(Effect.map((rows) => new Map(rows.map((row) => [row.id, row]))));
}

/** Writes a whole fit rating: it inserts the row, or replaces each field. */
export function saveFit(
  db: SyncDb.SqlDatabase,
  row: Omit<FitRow, 'roleProblem' | 'hiringContext'> &
    Partial<Pick<FitRow, 'roleProblem' | 'hiringContext'>>,
) {
  const normalized: FitRow = { roleProblem: '', hiringContext: '', ...row };
  return Sql.upsert(db, 'jobs_fits', Rows.decodeFitRow, Rows.encodeFitRow(normalized)).pipe(
    Effect.flatMap(storedRow('jobs_fits')),
  );
}

/** Deletes the fit rating of one job, and returns the row it deleted, if there was one. */
export function deleteFitRow(db: SyncDb.SqlDatabase, organizationId: string, jobId: string) {
  return Sql.rows(
    db,
    Rows.decodeFitRow,
    `DELETE FROM jobs_fits WHERE organization_id = ? AND id = ? RETURNING *`,
    [organizationId, jobId],
  );
}

/** The sources whose jobs a rating of found jobs takes: the pull and the three discovery sources. */
const foundSources = ['pull', ...Sources.sourceIds];

const day = 24 * 60 * 60 * 1000;

/** How well a title matches the title words: each word it holds counts its own words. */
export function titleMatchOf(title: string, titleWords: ReadonlyArray<string>): number {
  return titleWords
    .filter((word) => Places.containsPhrase(title, word))
    .reduce((sum, word) => sum + word.trim().split(/\s+/u).length, 0);
}

/** A found job as the queue of ratings orders it. */
export type Queued = {
  readonly id: string;
  readonly title: string;
  readonly postedAt: Date | null;
  readonly foundAt: Date;
};

type QueuedSqlRow = { id: string; title: string; posted_at: number | null; found_at: number };

function queuedFromSql(row: QueuedSqlRow): Queued {
  return {
    id: row.id,
    title: row.title,
    postedAt: SyncDb.fromNullableMs(row.posted_at),
    foundAt: SyncDb.fromMs(row.found_at),
  };
}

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
  db: SyncDb.SqlDatabase,
  organizationId: string,
  since: Date,
  limit: number,
  keep?: (job: Pick<JobRow, 'title' | 'company' | 'posting' | 'promptAlerts'>) => boolean,
) {
  return Effect.gen(function* () {
    const preferences = yield* JobsModule.findPreferences(db, organizationId);
    const rows = yield* db
      .unsafe<QueuedSqlRow & { company: string; posting: string; prompt_alerts: string }>(
        `SELECT j.id, j.title, j.company, j.posting, j.prompt_alerts, j.posted_at, j.found_at
       FROM jobs_jobs j
       WHERE j.organization_id = ? AND j.source IN (SELECT value FROM json_each(?))
         AND j.found_at >= ? AND (j.posting <> '' OR j.prompt_alerts <> '[]')
         AND NOT EXISTS (
           SELECT 1 FROM jobs_fits f WHERE f.organization_id = j.organization_id AND f.id = j.id
         )
       ORDER BY coalesce(j.posted_at, j.found_at) DESC, j.id
       ${keep ? '' : 'LIMIT ?'}`,
        [
          organizationId,
          SyncDb.jsonListParam(foundSources),
          SyncDb.toMs(since),
          ...(keep ? [] : [queueWindow]),
        ],
      )
      .pipe(
        Effect.map((matches) =>
          matches.map((row) => ({
            ...queuedFromSql(row),
            company: row.company,
            posting: row.posting,
            promptAlerts: SyncDb.fromJson(
              row.prompt_alerts,
              PromptGuard.promptAlertsField.promptAlerts.of,
            ),
          })),
        ),
      );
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
export function ratingsSince(db: SyncDb.SqlDatabase, organizationId: string, since: Date) {
  return DeepAttempts.countDeepAttemptsSince(db, organizationId, since);
}

/**
 * Quick-screened found jobs whose preliminary score meets the escalation floor
 * (`score >= 6`, not `Skip`, not level-under, no hard stops, and no missing
 * required qualifications), found at or after `since`, ordered like
 * `unratedFoundJobs` for automatic escalation to deep analysis (including
 * timed-out interrupted claims).
 */
export function escalatableFoundJobs(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  since: Date,
  limit: number,
  staleBefore: Date = new Date(0),
) {
  return Effect.gen(function* () {
    const preferences = yield* JobsModule.findPreferences(db, organizationId);
    const rows = yield* Sql.rows(
      db,
      queuedFromSql,
      `SELECT j.id, j.title, j.posted_at, j.found_at
       FROM jobs_jobs j JOIN jobs_fits f ON f.organization_id = j.organization_id AND f.id = j.id
       WHERE j.organization_id = ? AND j.source IN (SELECT value FROM json_each(?))
         AND j.found_at >= ? AND (j.posting <> '' OR j.prompt_alerts <> '[]')
         AND f.depth = 'quick' AND f.recommendation != 'Skip'
         AND f.score >= 6 AND f.level != 'under' AND f.stops = '[]'
         AND NOT EXISTS (
           SELECT 1 FROM json_each(CASE WHEN json_valid(f.qualifications) AND json_type(f.qualifications) = 'array' THEN f.qualifications ELSE '[]' END)
           WHERE json_extract(value, '$.kind') = 'required'
             AND json_extract(value, '$.status') = 'missing'
         )
         AND f.rated_at IS NOT NULL AND (
           (f.state = 'rated' AND f.deep_requested_at IS NULL)
           OR (f.state = 'rating' AND f.requested_at <= ?)
         )
       ORDER BY coalesce(j.posted_at, j.found_at) DESC, j.id LIMIT ?`,
      [
        organizationId,
        SyncDb.jsonListParam(foundSources),
        SyncDb.toMs(since),
        SyncDb.toMs(staleBefore),
        queueWindow,
      ],
    );
    return ratingOrder(rows, preferences?.titleWords ?? [])
      .slice(0, limit)
      .map((row) => row.id);
  });
}

/** Found jobs whose fit row currently sits in `'rating'` for retry recovery. */
export function inFlightFoundJobs(db: SyncDb.SqlDatabase, organizationId: string, since: Date) {
  return db
    .unsafe<{ id: string; depth: FitRow['depth']; rated_at: number | null }>(
      `SELECT j.id, f.depth, f.rated_at
     FROM jobs_jobs j JOIN jobs_fits f ON f.organization_id = j.organization_id AND f.id = j.id
     WHERE j.organization_id = ? AND j.source IN (SELECT value FROM json_each(?))
       AND j.found_at >= ? AND f.state = 'rating'`,
      [organizationId, SyncDb.jsonListParam(foundSources), SyncDb.toMs(since)],
    )
    .pipe(
      Effect.map((rows) =>
        rows.map((row) => ({
          id: row.id,
          depth: row.depth,
          ratedAt: SyncDb.fromNullableMs(row.rated_at),
        })),
      ),
    );
}

/** Each organization that holds at least one job. The check of the model writes their status. */
export function organizationsWithJobs(db: SyncDb.SqlDatabase) {
  return db
    .unsafe<{ organizationId: string }>(
      'SELECT DISTINCT organization_id AS organizationId FROM jobs_jobs',
    )
    .pipe(Effect.map((rows) => rows.map((row) => row.organizationId)));
}

export function findFitStatus(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeFitStatusRow,
    `SELECT * FROM jobs_fit_status WHERE organization_id = ? AND id = ?`,
    [organizationId, FitJobs.fitStatusId],
  ).pipe(Effect.map(first));
}

/** Writes the model status of an organization: it inserts the row, or replaces each field. */
export function saveFitStatus(db: SyncDb.SqlDatabase, row: FitStatusRow) {
  return Sql.upsert(
    db,
    'jobs_fit_status',
    Rows.decodeFitStatusRow,
    Rows.encodeFitStatusRow(row),
  ).pipe(Effect.flatMap(storedRow('jobs_fit_status')));
}

/** Every fit rating of an organization, as records. */
export function readFits(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(db, Rows.decodeFitRow, 'SELECT * FROM jobs_fits WHERE organization_id = ?', [
    organizationId,
  ]).pipe(Effect.map((rows) => rows.map(fitToRecord)));
}
