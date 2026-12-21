import { blankSource, sourceProblems, sourceRecord } from '@repo/jobs/contract/sources';
import type { Source, SourceId } from '@repo/jobs/contract/sources';
import { jobsJobs, jobsPreferences, jobsSources } from '@repo/jobs/repo/schema';
import type { SourceRow } from '@repo/jobs/repo/schema';
import { upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName, like } from 'drizzle-orm';
import { Effect } from 'effect';

/*
 * The rows of the sources that find jobs past the watched companies, and the
 * reads of jobs that those sources need: the organizations to read for, and
 * what a new job is checked against so it shows once.
 */

const iso = (date: Date | null) => (date ? date.toISOString() : '');

function oneOf<const Values extends ReadonlyArray<string>>(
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
    problem: oneOf(sourceProblems, row.problem),
    progress: row.progress,
    total: row.total,
    day: row.day,
    readsToday: row.dayReads,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const sourceChange = (row: SourceRow) =>
  upsertChange(sourceRecord, sourceToRecord(row), { organizationId: row.organizationId });

/** A source row as it is before its first read. */
function blankSourceRow(organizationId: string, id: SourceId, at: Date): SourceRow {
  const blank = blankSource(id);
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
export function findSource(db: DrizzleDatabase, organizationId: string, id: SourceId, at: Date) {
  return db
    .select()
    .from(jobsSources)
    .where(and(eq(jobsSources.organizationId, organizationId), eq(jobsSources.id, id)))
    .pipe(Effect.map((rows) => rows[0] ?? blankSourceRow(organizationId, id, at)));
}

/** Every stored source row of an organization, as records. */
export function readSources(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsSources)
    .where(eq(jobsSources.organizationId, organizationId))
    .pipe(Effect.map((rows) => rows.map(sourceToRecord)));
}

/** Writes a whole source: it inserts the row, or replaces each field. */
export function saveSource(db: DrizzleDatabase, row: SourceRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsSources)
    .values(row)
    .onConflictDoUpdate({ target: [jobsSources.organizationId, jobsSources.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsSources))));
}

/** The preferences of each organization that has set them. X writes whether it has its key for each. */
export function allPreferences(db: DrizzleDatabase) {
  return db.select().from(jobsPreferences);
}

/**
 * Each organization whose preferences hold a title word, with those
 * preferences. A source reads only for these: with no title word, it would
 * keep every posting it reads.
 */
export function organizationsWithTitleWords(db: DrizzleDatabase) {
  return db
    .select()
    .from(jobsPreferences)
    .pipe(
      Effect.map((rows) => rows.filter((row) => row.titleWords.some((word) => word.trim() !== ''))),
    );
}

/** The company, the title and the posting key of each job of an organization, to check a new one against. */
export function jobKeysOf(db: DrizzleDatabase, organizationId: string) {
  return db
    .select({
      company: jobsJobs.company,
      title: jobsJobs.title,
      postingKey: jobsJobs.postingKey,
    })
    .from(jobsJobs)
    .where(eq(jobsJobs.organizationId, organizationId));
}

/** The jobs of one source whose posting key starts with `prefix`, such as the jobs of one catalog board. */
export function jobsWithKeyPrefix(
  db: DrizzleDatabase,
  organizationId: string,
  source: SourceId,
  prefix: string,
) {
  return (
    db
      .select()
      .from(jobsJobs)
      .where(
        and(
          eq(jobsJobs.organizationId, organizationId),
          eq(jobsJobs.source, source),
          like(jobsJobs.postingKey, `${prefix}%`),
        ),
      )
      // `_` in a board name matches any character in LIKE, so the prefix is checked again.
      .pipe(Effect.map((rows) => rows.filter((row) => row.postingKey.startsWith(prefix))))
  );
}
