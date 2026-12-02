import { jobsDismissed } from '@repo/jobs/repo/schema';
import { inJson } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { and, eq } from 'drizzle-orm';
import { Effect } from 'effect';

/*
 * The postings of the jobs that the owner deleted. A pull skips each one, so
 * a deleted job never comes back. It is server data: no record syncs it.
 */

/** Remembers the posting of a deleted job, so a pull does not add it again. */
export function dismissPosting(
  db: DrizzleDatabase,
  organizationId: string,
  postingKey: string,
  at: Date,
) {
  return db
    .insert(jobsDismissed)
    .values({ organizationId, postingKey, dismissedAt: at })
    .onConflictDoNothing();
}

/** Forgets a dismissed posting, when the owner adds it again by hand. */
export function undismissPosting(db: DrizzleDatabase, organizationId: string, postingKey: string) {
  return db
    .delete(jobsDismissed)
    .where(
      and(
        eq(jobsDismissed.organizationId, organizationId),
        eq(jobsDismissed.postingKey, postingKey),
      ),
    );
}

/** The posting keys of the jobs that the owner deleted, among these keys. */
export function dismissedAmong(
  db: DrizzleDatabase,
  organizationId: string,
  postingKeys: ReadonlyArray<string>,
) {
  if (postingKeys.length === 0) {
    return Effect.succeed(new Set<string>());
  }
  return db
    .select({ postingKey: jobsDismissed.postingKey })
    .from(jobsDismissed)
    .where(
      and(
        eq(jobsDismissed.organizationId, organizationId),
        inJson(jobsDismissed.postingKey, postingKeys),
      ),
    )
    .pipe(Effect.map((rows) => new Set(rows.map((row) => row.postingKey))));
}
