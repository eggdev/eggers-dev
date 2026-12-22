import * as Boards from '@repo/jobs/contract/boards';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as TriageDigestModule from '@repo/jobs/contract/triage-digest';
import type { ClosestRejected, TriageDigest } from '@repo/jobs/contract/triage-digest';
import type { TriageDigestRow, ScreenedRow } from '@repo/jobs/repo/rows-boards';
import * as Rows from '@repo/jobs/repo/rows-boards';
import * as Screened from '@repo/jobs/repo/screened';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

function recordOf(row: TriageDigestRow): TriageDigest {
  return {
    id: row.id,
    windowHours: row.windowHours,
    screenedCount: row.screenedCount,
    keptCount: row.keptCount,
    rejectedCount: row.rejectedCount,
    spamCount: row.spamCount,
    closestRejected: row.closestRejected.map((item) => ({ ...item })),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const triageDigestChange = (row: TriageDigestRow) =>
  Change.upsertChange(TriageDigestModule.triageDigestRecord, recordOf(row), {
    organizationId: row.organizationId,
  });

export function findTriageDigest(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeTriageDigestRow,
    `SELECT * FROM jobs_triage_digest WHERE organization_id = ? AND id = ?`,
    [organizationId, TriageDigestModule.triageDigestId],
  ).pipe(Effect.map((rows) => rows[0]));
}

function saveTriageDigest(db: SyncDb.SqlDatabase, row: TriageDigestRow) {
  return Sql.upsert(
    db,
    'jobs_triage_digest',
    Rows.decodeTriageDigestRow,
    Rows.encodeTriageDigestRow(row),
  ).pipe(Effect.flatMap(storedRow('jobs_triage_digest')));
}

function closestEntryOf(row: ScreenedRow): ClosestRejected | null {
  const title = row.title.trim();
  const company = row.company.trim();
  if (!title) {
    return null;
  }
  const hasInjection =
    PromptGuard.scanListingForInjections({ company, title, posting: '' }).allAlerts.length > 0;
  if (hasInjection) {
    return null;
  }
  return {
    postingKey: row.postingKey,
    company: company.slice(0, TriageDigestModule.triageDigestLimits.company),
    title: title.slice(0, TriageDigestModule.triageDigestLimits.title),
    url: Boards.isWebAddress(row.url)
      ? row.url.trim().slice(0, TriageDigestModule.triageDigestLimits.url)
      : '',
    score: row.score,
    confidence: row.confidence,
    screenedAt: row.screenedAt.toISOString(),
  };
}

function sameDigestContent(
  a: TriageDigestRow,
  b: {
    readonly windowHours: number;
    readonly screenedCount: number;
    readonly keptCount: number;
    readonly rejectedCount: number;
    readonly spamCount: number;
    readonly closestRejected: ReadonlyArray<ClosestRejected>;
  },
): boolean {
  return (
    a.windowHours === b.windowHours &&
    a.screenedCount === b.screenedCount &&
    a.keptCount === b.keptCount &&
    a.rejectedCount === b.rejectedCount &&
    a.spamCount === b.spamCount &&
    JSON.stringify(a.closestRejected) === JSON.stringify(b.closestRejected)
  );
}

/**
 * Recomputes the organization's rolling 24-hour triage digest from `jobs_screened`
 * and returns the synced `TriageDigest` change.
 */
export function refreshTriageDigest(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  at: Date,
  skipUnchanged = false,
) {
  return Effect.gen(function* () {
    const existing = yield* findTriageDigest(db, organizationId);
    const effectiveAt =
      existing && existing.updatedAt.getTime() > at.getTime() ? existing.updatedAt : at;
    const cutoff = new Date(
      effectiveAt.getTime() - TriageDigestModule.triageDigestLimits.windowHours * 60 * 60 * 1000,
    );
    const rows = yield* Sql.rows(
      db,
      Rows.decodeScreenedRow,
      'SELECT * FROM jobs_screened WHERE organization_id = ? AND screened_at >= ?',
      [organizationId, SyncDb.toMs(cutoff)],
    );
    let keptCount = 0;
    let rejectedCount = 0;
    let spamCount = 0;
    const nearMisses: ScreenedRow[] = [];
    for (const row of rows) {
      if (row.decision === 'keep') {
        keptCount += 1;
      } else if (row.profileVersion === 'deterministic') {
        spamCount += 1;
      } else {
        rejectedCount += 1;
        nearMisses.push(row);
      }
    }
    const closestRejected = nearMisses
      .toSorted(
        (a, b) =>
          b.score - a.score ||
          b.confidence - a.confidence ||
          b.screenedAt.getTime() - a.screenedAt.getTime() ||
          a.postingKey.localeCompare(b.postingKey),
      )
      .flatMap((row) => {
        const entry = closestEntryOf(row);
        return entry ? [entry] : [];
      })
      .slice(0, TriageDigestModule.triageDigestLimits.closest);
    const nextContent = {
      windowHours: TriageDigestModule.triageDigestLimits.windowHours,
      screenedCount: rows.length,
      keptCount,
      rejectedCount,
      spamCount,
      closestRejected,
    };
    if (skipUnchanged && existing && sameDigestContent(existing, nextContent)) {
      return [];
    }
    const saved = yield* saveTriageDigest(db, {
      id: TriageDigestModule.triageDigestId,
      organizationId,
      ...nextContent,
      updatedAt: effectiveAt,
    });
    return [triageDigestChange(saved)];
  });
}

/**
 * Persists new `jobs_screened` rows and refreshes `TriageDigest`. On empty sweeps,
 * refreshes any non-empty existing digest so entries older than 24 hours expire cleanly.
 */
export function saveScreenedAndRefreshDigest(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  rows: ReadonlyArray<ScreenedRow>,
  at: Date,
) {
  return Effect.gen(function* () {
    if (rows.length > 0) {
      yield* Screened.saveScreenedBatch(db, rows);
      return yield* refreshTriageDigest(db, organizationId, at);
    }
    const existing = yield* findTriageDigest(db, organizationId);
    if (!existing || (existing.screenedCount === 0 && existing.closestRejected.length === 0)) {
      return [];
    }
    return yield* refreshTriageDigest(db, organizationId, at, true);
  });
}
