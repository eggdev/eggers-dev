import * as Rows from '@repo/jobs/repo/rows-boards';
import type { ScreenedRow } from '@repo/jobs/repo/rows-boards';
import * as Sql from '@repo/jobs/repo/sql';
import * as SyncDb from '@repo/sync/service/database';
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
  db: SyncDb.SqlDatabase,
  organizationId: string,
  postingKeys: ReadonlyArray<string>,
) {
  return Sql.rows(
    db,
    Rows.decodeScreenedRow,
    `SELECT * FROM jobs_screened
     WHERE organization_id = ? AND posting_key IN (SELECT value FROM json_each(?))`,
    [organizationId, SyncDb.jsonListParam(postingKeys)],
  ).pipe(
    Effect.map(
      (rows): ReadonlyMap<string, ScreenedRow> => new Map(rows.map((row) => [row.postingKey, row])),
    ),
  );
}

/** Inserts or updates rapid-triage cache entries in DO SQLite-safe chunks. */
export function saveScreenedBatch(
  db: SyncDb.SqlDatabase,
  rows: ReadonlyArray<
    Omit<ScreenedRow, 'company' | 'title' | 'url'> &
      Partial<Pick<ScreenedRow, 'company' | 'title' | 'url'>>
  >,
) {
  return Sql.insertBatch(
    db,
    'jobs_screened',
    rows.map((row) => Rows.encodeScreenedRow(screenedRowOf(row))),
    `ON CONFLICT (organization_id, posting_key) DO UPDATE SET
       content_hash = excluded.content_hash, profile_version = excluded.profile_version,
       decision = excluded.decision, score = excluded.score, confidence = excluded.confidence,
       company = excluded.company, title = excluded.title, url = excluded.url, screened_at = excluded.screened_at
     WHERE jobs_screened.screened_at <= excluded.screened_at`,
  );
}

/** Removes any cached rejection for `postingKey` when the owner adds the posting by hand. */
export function unscreenPosting(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  postingKey: string,
) {
  return db
    .unsafe(
      'DELETE FROM jobs_screened WHERE organization_id = ? AND posting_key = ? RETURNING posting_key',
      [organizationId, postingKey],
    )
    .pipe(Effect.map((rows) => rows.length > 0));
}

/**
 * Removes a single unambiguous cached rejection matching `url` (never deleting unrelated rows
 * when multiple postings share a URL).
 */
export function unscreenByUrl(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  url: string,
  meta?: { readonly company: string; readonly title: string },
) {
  const trimmed = url.trim();
  if (!trimmed) {
    return Effect.succeed(false);
  }
  return Effect.gen(function* () {
    const matches = yield* db.unsafe<{ postingKey: string; company: string; title: string }>(
      'SELECT posting_key AS postingKey, company, title FROM jobs_screened WHERE organization_id = ? AND url = ?',
      [organizationId, trimmed],
    );
    if (matches.length === 0) {
      return false;
    }
    let targetKey = matches.length === 1 ? matches[0]?.postingKey : undefined;
    if (!targetKey && meta) {
      const targetCompany = meta.company.trim().toLowerCase();
      const targetTitle = meta.title.trim().toLowerCase();
      const exact = matches.filter(
        (row) =>
          row.company.trim().toLowerCase() === targetCompany &&
          row.title.trim().toLowerCase() === targetTitle,
      );
      if (exact.length === 1) {
        targetKey = exact[0]?.postingKey;
      }
    }
    if (!targetKey) {
      return false;
    }
    return yield* unscreenPosting(db, organizationId, targetKey);
  });
}

/** Every screening cache row for an organization. Used by tests. */
export function readScreened(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeScreenedRow,
    'SELECT * FROM jobs_screened WHERE organization_id = ?',
    [organizationId],
  );
}
