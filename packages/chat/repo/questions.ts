import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

/** The two sliding windows of the public chat: one for each visitor, one for all of them. */
export type Windows = {
  readonly perVisitor: number;
  readonly visitorWindowMs: number;
  readonly overall: number;
  readonly overallWindowMs: number;
};

/** What a question meets: room in both windows, or the full window and its oldest question. */
type Taken =
  | { readonly taken: true }
  | { readonly taken: false; readonly who: 'visitor' | 'all'; readonly oldest: number };

/** How many questions are inside a window, and the time of the oldest one. */
function windowOf(db: SyncDb.SqlDatabase, since: number, visitor?: string) {
  const select = 'SELECT count(*) AS questions, min(at) AS oldest FROM chat_questions WHERE at > ?';
  return db
    .unsafe<{ readonly questions: number; readonly oldest: number | null }>(
      visitor === undefined ? select : `${select} AND visitor = ?`,
      visitor === undefined ? [since] : [since, visitor],
    )
    .pipe(
      Effect.map(([row]) => ({
        questions: SyncDb.asNumber(row?.questions),
        oldest: SyncDb.asNumber(row?.oldest),
      })),
    );
}

/**
 * Takes one question of `visitor`, a SHA-256, at `now`, or names the window
 * that is full. One transaction deletes each question older than the longest
 * window, counts the questions of all visitors and of this one, and writes
 * the new one. A refused question writes no row, so the overall limit bounds
 * the table.
 */
export function takeQuestion(
  db: SyncDb.SqlDatabase,
  visitor: string,
  now: number,
  windows: Windows,
) {
  return db.withTransaction(
    Effect.gen(function* () {
      const longest = Math.max(windows.visitorWindowMs, windows.overallWindowMs);
      yield* db.unsafe('DELETE FROM chat_questions WHERE at <= ?', [now - longest]);
      const all = yield* windowOf(db, now - windows.overallWindowMs);
      if (all.questions >= windows.overall) {
        return { taken: false, who: 'all', oldest: all.oldest } satisfies Taken;
      }
      const own = yield* windowOf(db, now - windows.visitorWindowMs, visitor);
      if (own.questions >= windows.perVisitor) {
        return { taken: false, who: 'visitor', oldest: own.oldest } satisfies Taken;
      }
      yield* db.unsafe('INSERT INTO chat_questions (visitor, at) VALUES (?, ?)', [visitor, now]);
      return { taken: true } satisfies Taken;
    }),
  );
}
