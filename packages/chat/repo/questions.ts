import { chatQuestions } from '@repo/chat/repo/schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { and, count, eq, gt, lte, min } from 'drizzle-orm';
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
function windowOf(db: DrizzleDatabase, since: number, visitor?: string) {
  return db
    .select({ questions: count(), oldest: min(chatQuestions.at) })
    .from(chatQuestions)
    .where(
      and(
        gt(chatQuestions.at, since),
        visitor === undefined ? undefined : eq(chatQuestions.visitor, visitor),
      ),
    )
    .pipe(Effect.map(([row]) => ({ questions: row?.questions ?? 0, oldest: row?.oldest ?? 0 })));
}

/**
 * Takes one question of `visitor`, a SHA-256, at `now`, or names the window
 * that is full. One transaction deletes each question older than the longest
 * window, counts the questions of all visitors and of this one, and writes
 * the new one. A refused question writes no row, so the overall limit bounds
 * the table.
 */
export function takeQuestion(db: DrizzleDatabase, visitor: string, now: number, windows: Windows) {
  return db.transaction((tx) =>
    Effect.gen(function* () {
      const longest = Math.max(windows.visitorWindowMs, windows.overallWindowMs);
      yield* tx.delete(chatQuestions).where(lte(chatQuestions.at, now - longest));
      const all = yield* windowOf(tx, now - windows.overallWindowMs);
      if (all.questions >= windows.overall) {
        return { taken: false, who: 'all', oldest: all.oldest } satisfies Taken;
      }
      const own = yield* windowOf(tx, now - windows.visitorWindowMs, visitor);
      if (own.questions >= windows.perVisitor) {
        return { taken: false, who: 'visitor', oldest: own.oldest } satisfies Taken;
      }
      yield* tx.insert(chatQuestions).values({ visitor, at: now });
      return { taken: true } satisfies Taken;
    }),
  );
}
