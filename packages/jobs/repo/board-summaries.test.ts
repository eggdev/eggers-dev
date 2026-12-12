import { expect, test } from 'bun:test';

import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import { boardSummaryToRow, saveBoardSummary } from '@repo/jobs/repo/board-summaries';
import { jobsBoardSummaries } from '@repo/jobs/repo/schema';
import { JobsTest } from '@repo/jobs/testing/jobs';
import { Database } from '@repo/sync/service/database';
import { and, eq } from 'drizzle-orm';
import { Effect } from 'effect';

const orgId = 'org-test';

const summaryAt = (
  checkedAt: string,
  totalOpenings: number,
  sweOpenings: number,
): BoardSummary => ({
  id: 'greenhouse:fernwick',
  boardUrl: 'https://job-boards.greenhouse.io/fernwick',
  totalOpenings,
  sweOpenings,
  newestPostedAt: totalOpenings > 0 ? checkedAt : '',
  newestSweAt: sweOpenings > 0 ? checkedAt : '',
  workplaces: totalOpenings > 0 ? ['Remote'] : [],
  paySummary: sweOpenings > 0 ? '$180k–$220k' : '',
  checkedAt,
});

test('saveBoardSummary refuses older writes and accepts newer or equal writes in SQLite', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      const first = yield* saveBoardSummary(
        db,
        boardSummaryToRow(summaryAt('2026-12-11T12:01:00.000Z', 2, 1), orgId),
      );
      const stale = yield* saveBoardSummary(
        db,
        boardSummaryToRow(summaryAt('2026-12-11T12:00:00.000Z', 1, 0), orgId),
      );
      const storedAfterStale = yield* db
        .select()
        .from(jobsBoardSummaries)
        .where(
          and(
            eq(jobsBoardSummaries.organizationId, orgId),
            eq(jobsBoardSummaries.id, 'greenhouse:fernwick'),
          ),
        );
      const fresher = yield* saveBoardSummary(
        db,
        boardSummaryToRow(summaryAt('2026-12-11T12:02:00.000Z', 0, 0), orgId),
      );
      return { first, stale, storedAfterStale, fresher };
    }).pipe(Effect.provide(JobsTest())),
  );

  expect(result.first?.totalOpenings).toBe(2);
  expect(result.stale).toBeNull();
  expect(result.storedAfterStale).toHaveLength(1);
  expect(result.storedAfterStale[0]?.totalOpenings).toBe(2);
  expect(result.storedAfterStale[0]?.sweOpenings).toBe(1);
  expect(result.storedAfterStale[0]?.checkedAt.toISOString()).toBe('2026-12-11T12:01:00.000Z');
  expect(result.fresher?.totalOpenings).toBe(0);
});
