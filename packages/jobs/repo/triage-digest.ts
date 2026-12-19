import { isWebAddress } from '@repo/jobs/contract/boards';
import { scanListingForInjections } from '@repo/jobs/contract/prompt-guard';
import {
  triageDigestId,
  triageDigestLimits,
  triageDigestRecord,
} from '@repo/jobs/contract/triage-digest';
import type { ClosestRejected, TriageDigest } from '@repo/jobs/contract/triage-digest';
import { jobsTriageDigest } from '@repo/jobs/repo/career-schema';
import type { TriageDigestRow } from '@repo/jobs/repo/career-schema';
import { saveScreenedBatch } from '@repo/jobs/repo/screened';
import { jobsScreened } from '@repo/jobs/repo/triage-schema';
import type { ScreenedRow } from '@repo/jobs/repo/triage-schema';
import { upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName, gte } from 'drizzle-orm';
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
  upsertChange(triageDigestRecord, recordOf(row), { organizationId: row.organizationId });

export function findTriageDigest(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsTriageDigest)
    .where(
      and(
        eq(jobsTriageDigest.organizationId, organizationId),
        eq(jobsTriageDigest.id, triageDigestId),
      ),
    )
    .pipe(Effect.map((rows) => rows[0]));
}

function saveTriageDigest(db: DrizzleDatabase, row: TriageDigestRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsTriageDigest)
    .values(row)
    .onConflictDoUpdate({
      target: [jobsTriageDigest.organizationId, jobsTriageDigest.id],
      set: fields,
    })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsTriageDigest))));
}

function closestEntryOf(row: ScreenedRow): ClosestRejected | null {
  const title = row.title.trim();
  const company = row.company.trim();
  if (!title) {
    return null;
  }
  const hasInjection =
    scanListingForInjections({ company, title, posting: '' }).allAlerts.length > 0;
  if (hasInjection) {
    return null;
  }
  return {
    postingKey: row.postingKey,
    company: company.slice(0, triageDigestLimits.company),
    title: title.slice(0, triageDigestLimits.title),
    url: isWebAddress(row.url) ? row.url.trim().slice(0, triageDigestLimits.url) : '',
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
  db: DrizzleDatabase,
  organizationId: string,
  at: Date,
  skipUnchanged = false,
) {
  return Effect.gen(function* () {
    const existing = yield* findTriageDigest(db, organizationId);
    const effectiveAt =
      existing && existing.updatedAt.getTime() > at.getTime() ? existing.updatedAt : at;
    const cutoff = new Date(
      effectiveAt.getTime() - triageDigestLimits.windowHours * 60 * 60 * 1000,
    );
    const rows = yield* db
      .select()
      .from(jobsScreened)
      .where(
        and(eq(jobsScreened.organizationId, organizationId), gte(jobsScreened.screenedAt, cutoff)),
      );
    let keptCount = 0;
    let rejectedCount = 0;
    let spamCount = 0;
    const nearMisses: Array<ScreenedRow> = [];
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
      .slice(0, triageDigestLimits.closest);
    const nextContent = {
      windowHours: triageDigestLimits.windowHours,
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
      id: triageDigestId,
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
  db: DrizzleDatabase,
  organizationId: string,
  rows: ReadonlyArray<ScreenedRow>,
  at: Date,
) {
  return Effect.gen(function* () {
    if (rows.length > 0) {
      yield* saveScreenedBatch(db, rows);
      return yield* refreshTriageDigest(db, organizationId, at);
    }
    const existing = yield* findTriageDigest(db, organizationId);
    if (!existing || (existing.screenedCount === 0 && existing.closestRejected.length === 0)) {
      return [];
    }
    return yield* refreshTriageDigest(db, organizationId, at, true);
  });
}
