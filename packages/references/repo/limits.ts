import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

/** Sliding rate-limit windows for public introduction requests. */
export type IntroLimitWindows = {
  readonly perVisitor: number;
  readonly visitorWindowMs: number;
  readonly overall: number;
  readonly overallWindowMs: number;
};

type Taken =
  | { readonly taken: true }
  | { readonly taken: false; readonly who: 'visitor' | 'all'; readonly oldest: number };

function windowCount(db: SyncDb.SqlDatabase, since: number, visitor?: string) {
  const base =
    'SELECT count(*) AS attempts, min(at) AS oldest FROM references_intro_limits WHERE at > ?';
  return db
    .unsafe<{ readonly attempts: number; readonly oldest: number | null }>(
      visitor === undefined ? base : `${base} AND visitor = ?`,
      visitor === undefined ? [since] : [since, visitor],
    )
    .pipe(
      Effect.map(([row]) => ({
        attempts: SyncDb.asNumber(row?.attempts),
        oldest: SyncDb.asNumber(row?.oldest),
      })),
    );
}

/**
 * Atomically checks both overall and per-visitor sliding windows and records
 * one attempt when allowed. Refused attempts write no row.
 */
export function takeIntroAttempt(
  db: SyncDb.SqlDatabase,
  visitor: string,
  now: number,
  windows: IntroLimitWindows,
) {
  return db.withTransaction(
    Effect.gen(function* () {
      const longest = Math.max(windows.visitorWindowMs, windows.overallWindowMs);
      yield* db.unsafe('DELETE FROM references_intro_limits WHERE at <= ?', [now - longest]);
      const all = yield* windowCount(db, now - windows.overallWindowMs);
      if (all.attempts >= windows.overall) {
        return { taken: false, who: 'all', oldest: all.oldest } satisfies Taken;
      }
      const own = yield* windowCount(db, now - windows.visitorWindowMs, visitor);
      if (own.attempts >= windows.perVisitor) {
        return { taken: false, who: 'visitor', oldest: own.oldest } satisfies Taken;
      }
      yield* db.unsafe('INSERT INTO references_intro_limits (visitor, at) VALUES (?, ?)', [
        visitor,
        now,
      ]);
      return { taken: true } satisfies Taken;
    }),
  );
}
