import { jobsScreened } from '@repo/jobs/repo/triage-schema';
import type { ScreenedRow } from '@repo/jobs/repo/triage-schema';
import { inChunks, inJson, rowsPerInsert } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { and, eq, sql } from 'drizzle-orm';
import { Effect } from 'effect';

/*
 * Server-only cache of Laya rapid-triage decisions per posting key, content
 * hash and career-profile version so repeat board pulls do not re-screen
 * unchanged off-target postings.
 */

export function screenedRowOf(
  fields: Omit<ScreenedRow, 'company' | 'title' | 'url'> &
    Partial<Pick<ScreenedRow, 'company' | 'title' | 'url'>>,
): ScreenedRow {
  return { company: '', title: '', url: '', ...fields };
}

/** Looks up cached screening rows among `postingKeys` for one organization. */
export function findScreenedAmong(
  db: DrizzleDatabase,
  organizationId: string,
  postingKeys: ReadonlyArray<string>,
) {
  if (postingKeys.length === 0) {
    return Effect.succeed(new Map<string, ScreenedRow>() as ReadonlyMap<string, ScreenedRow>);
  }
  return db
    .select()
    .from(jobsScreened)
    .where(
      and(
        eq(jobsScreened.organizationId, organizationId),
        inJson(jobsScreened.postingKey, postingKeys),
      ),
    )
    .pipe(
      Effect.map(
        (rows): ReadonlyMap<string, ScreenedRow> =>
          new Map(rows.map((row) => [row.postingKey, row])),
      ),
    );
}

/** Inserts or updates rapid-triage cache entries in DO SQLite-safe chunks. */
export function saveScreenedBatch(
  db: DrizzleDatabase,
  rows: ReadonlyArray<
    Omit<ScreenedRow, 'company' | 'title' | 'url'> &
      Partial<Pick<ScreenedRow, 'company' | 'title' | 'url'>>
  >,
) {
  if (rows.length === 0) {
    return Effect.void;
  }
  const normalized = rows.map(screenedRowOf);
  return inChunks(normalized, rowsPerInsert(jobsScreened), (chunk) =>
    db
      .insert(jobsScreened)
      .values([...chunk])
      .onConflictDoUpdate({
        target: [jobsScreened.organizationId, jobsScreened.postingKey],
        set: {
          contentHash: sql`excluded.content_hash`,
          profileVersion: sql`excluded.profile_version`,
          decision: sql`excluded.decision`,
          score: sql`excluded.score`,
          confidence: sql`excluded.confidence`,
          company: sql`excluded.company`,
          title: sql`excluded.title`,
          url: sql`excluded.url`,
          screenedAt: sql`excluded.screened_at`,
        },
      }),
  );
}

/** Removes any cached rejection for `postingKey` when the owner adds the posting by hand. */
export function unscreenPosting(db: DrizzleDatabase, organizationId: string, postingKey: string) {
  return db
    .delete(jobsScreened)
    .where(
      and(eq(jobsScreened.organizationId, organizationId), eq(jobsScreened.postingKey, postingKey)),
    )
    .returning({ postingKey: jobsScreened.postingKey })
    .pipe(Effect.map((rows) => rows.length > 0));
}

/** Removes any cached rejection matching `url` (e.g. HN/X near-misses promoted from the digest). */
export function unscreenByUrl(db: DrizzleDatabase, organizationId: string, url: string) {
  const trimmed = url.trim();
  if (!trimmed) {
    return Effect.succeed(false);
  }
  return db
    .delete(jobsScreened)
    .where(and(eq(jobsScreened.organizationId, organizationId), eq(jobsScreened.url, trimmed)))
    .returning({ postingKey: jobsScreened.postingKey })
    .pipe(Effect.map((rows) => rows.length > 0));
}

/** Every screening cache row for an organization. Used by tests. */
export function readScreened(db: DrizzleDatabase, organizationId: string) {
  return db.select().from(jobsScreened).where(eq(jobsScreened.organizationId, organizationId));
}
