import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

/*
 * The postings of the jobs that the owner deleted. A pull skips each one, so
 * a deleted job never comes back. It is server data: no record syncs it.
 */

/** Remembers the posting of a deleted job, so a pull does not add it again. */
export function dismissPosting(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  postingKey: string,
  at: Date,
) {
  return db.unsafe(
    `INSERT INTO jobs_dismissed (organization_id, posting_key, dismissed_at)
     VALUES (?, ?, ?) ON CONFLICT DO NOTHING`,
    [organizationId, postingKey, SyncDb.toMs(at)],
  );
}

/** Forgets a dismissed posting, when the owner adds it again by hand. */
export function undismissPosting(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  postingKey: string,
) {
  return db.unsafe('DELETE FROM jobs_dismissed WHERE organization_id = ? AND posting_key = ?', [
    organizationId,
    postingKey,
  ]);
}

/** The posting keys of the jobs that the owner deleted, among these keys. */
export function dismissedAmong(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  postingKeys: ReadonlyArray<string>,
) {
  return db
    .unsafe<{ posting_key: string }>(
      `SELECT posting_key FROM jobs_dismissed
     WHERE organization_id = ? AND posting_key IN (SELECT value FROM json_each(?))`,
      [organizationId, SyncDb.jsonListParam(postingKeys)],
    )
    .pipe(Effect.map((rows) => new Set(rows.map((row) => row.posting_key))));
}
