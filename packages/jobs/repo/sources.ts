import * as Sources from '@repo/jobs/contract/sources';
import type { Source, SourceId } from '@repo/jobs/contract/sources';
import * as Rows from '@repo/jobs/repo/rows-jobs';
import type { SourceRow } from '@repo/jobs/repo/rows-jobs';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import type * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

/*
 * The rows of the sources that find jobs past the watched companies, and the
 * reads of jobs that those sources need: the organizations to read for, and
 * what a new job is checked against so it shows once.
 */

const iso = (date: Date | null) => (date ? date.toISOString() : '');

function oneOf<const Values extends readonly [string, ...string[]]>(
  values: Values,
  value: string,
): Values[number] {
  return values.find((item) => item === value) ?? values[0];
}

function sourceToRecord(row: SourceRow): Source {
  return {
    id: row.id,
    enabled: row.enabled,
    available: row.available,
    lastReadAt: iso(row.lastReadAt),
    problem: oneOf(Sources.sourceProblems, row.problem),
    progress: row.progress,
    total: row.total,
    day: row.day,
    readsToday: row.dayReads,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const sourceChange = (row: SourceRow) =>
  Change.upsertChange(Sources.sourceRecord, sourceToRecord(row), {
    organizationId: row.organizationId,
  });

/** A source row as it is before its first read. */
function blankSourceRow(organizationId: string, id: SourceId, at: Date): SourceRow {
  const blank = Sources.blankSource(id);
  return {
    id,
    organizationId,
    enabled: blank.enabled,
    available: blank.available,
    lastReadAt: null,
    problem: '',
    cursor: '',
    cycleStartedAt: null,
    progress: 0,
    total: 0,
    day: '',
    dayReads: 0,
    updatedAt: at,
  };
}

/** The row of one source of an organization, or a blank one when it has none yet. */
export function findSource(db: SyncDb.SqlDatabase, organizationId: string, id: SourceId, at: Date) {
  return Sql.rows(
    db,
    Rows.decodeSourceRow,
    `SELECT * FROM jobs_sources WHERE organization_id = ? AND id = ?`,
    [organizationId, id],
  ).pipe(Effect.map((rows) => rows[0] ?? blankSourceRow(organizationId, id, at)));
}

/** Every stored source row of an organization, as records. */
export function readSources(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeSourceRow,
    'SELECT * FROM jobs_sources WHERE organization_id = ?',
    [organizationId],
  ).pipe(Effect.map((rows) => rows.map(sourceToRecord)));
}

/** Writes a whole source: it inserts the row, or replaces each field. */
export function saveSource(db: SyncDb.SqlDatabase, row: SourceRow) {
  return Sql.upsert(db, 'jobs_sources', Rows.decodeSourceRow, Rows.encodeSourceRow(row)).pipe(
    Effect.flatMap(storedRow('jobs_sources')),
  );
}

/** The preferences of each organization that has set them. X writes whether it has its key for each. */
export function allPreferences(db: SyncDb.SqlDatabase) {
  return Sql.rows(db, Rows.decodePreferencesRow, 'SELECT * FROM jobs_preferences');
}

/**
 * Each organization whose preferences hold a title word, with those
 * preferences. A source reads only for these: with no title word, it would
 * keep every posting it reads.
 */
export function organizationsWithTitleWords(db: SyncDb.SqlDatabase) {
  return Sql.rows(db, Rows.decodePreferencesRow, 'SELECT * FROM jobs_preferences').pipe(
    Effect.map((rows) => rows.filter((row) => row.titleWords.some((word) => word.trim() !== ''))),
  );
}

/** The company, the title and the posting key of each job of an organization, to check a new one against. */
export function jobKeysOf(db: SyncDb.SqlDatabase, organizationId: string) {
  return db.unsafe<{ company: string; title: string; postingKey: string }>(
    'SELECT company, title, posting_key AS postingKey FROM jobs_jobs WHERE organization_id = ?',
    [organizationId],
  );
}

function prefixUpperBound(prefix: string): string | undefined {
  const codePoints = [...prefix];
  while (codePoints.length > 0) {
    const last = codePoints.pop() ?? '';
    const code = last.codePointAt(0);
    if (code !== undefined && code < 0x10_ff_ff) {
      // Skip UTF-16 surrogate code points so bounds stay valid UTF-8/UTF-16.
      const next = code === 0xd7_ff ? 0xe0_00 : code + 1;
      return `${codePoints.join('')}${String.fromCodePoint(next)}`;
    }
  }
  return undefined;
}

/** The jobs of one source whose posting key starts with `prefix`, such as the jobs of one catalog board. */
export function jobsWithKeyPrefix(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  source: SourceId,
  prefix: string,
) {
  if (prefix === '') {
    return Sql.rows(
      db,
      Rows.decodeJobRow,
      'SELECT * FROM jobs_jobs WHERE organization_id = ? AND source = ?',
      [organizationId, source],
    );
  }
  const upper = prefixUpperBound(prefix);
  const query = upper
    ? {
        sql: 'SELECT * FROM jobs_jobs WHERE organization_id = ? AND source = ? AND posting_key >= ? AND posting_key < ?',
        params: [organizationId, source, prefix, upper] as const,
      }
    : {
        sql: 'SELECT * FROM jobs_jobs WHERE organization_id = ? AND source = ? AND posting_key >= ?',
        params: [organizationId, source, prefix] as const,
      };
  return Sql.rows(db, Rows.decodeJobRow, query.sql, query.params).pipe(
    Effect.map((rows) => rows.filter((row) => row.postingKey.startsWith(prefix))),
  );
}
