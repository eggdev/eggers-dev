import { expect, test } from 'bun:test';

import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as BoardOpeningsSearch from '@repo/jobs/repo/board-openings-search';
import * as BoardSummaries from '@repo/jobs/repo/board-summaries';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';

const orgA = 'org-alpha';
const now = Date.parse('2026-12-12T12:00:00.000Z');
const hourMs = 3_600_000;
const dayMs = 86_400_000;

const sampleDirectory: ReadonlyArray<DirectoryBoard> = DirectoryBoards.directoryBoardsOf(
  'alpha\talpha.example\tboard\tashby\talpha\thttps://jobs.ashbyhq.com/alpha',
  'alpha.example\tstartup\t45\tSan Francisco, CA\tAI Infrastructure',
);

test('replaceBoardOpenings chunks >15-row batches under DO parameter limits, deduplicates, and honors expiration', async () => {
  const board = { provider: 'ashby' as const, eu: false, name: 'alpha', postingId: '' };
  const boardUrl = 'https://jobs.ashbyhq.com/alpha';
  const manyOpenings = [
    ...globalThis.Array.from({ length: 22 }, (_, i) => ({
      postingId: `swe-${i}`,
      title: i === 0 ? 'ExpiringLead Software Engineer' : `Software Engineer ${i}`,
      place: 'Remote',
      department: 'Engineering',
      workplace: 'Remote',
      postedAt: new Date(now - (i + 1) * hourMs).toISOString(),
      closesAt: i === 0 ? new Date(now + 2 * hourMs).toISOString() : null,
      pay: i < 3 ? `$${180 + i * 20}k` : '',
      url: `${boardUrl}/swe-${i}`,
    })),
    // Duplicate postingId should be ignored.
    {
      postingId: 'swe-1',
      title: 'Duplicate Software Engineer',
      place: 'Remote',
      department: 'Engineering',
      workplace: 'Remote',
      postedAt: new Date(now - hourMs).toISOString(),
      closesAt: null,
      pay: '',
      url: `${boardUrl}/swe-1-dup`,
    },
    // Blank ID/title and already-expired rows must not be stored.
    {
      postingId: '',
      title: 'Missing ID',
      place: 'Remote',
      department: 'Engineering',
      workplace: 'Remote',
      postedAt: new Date(now - hourMs).toISOString(),
      closesAt: null,
      pay: '',
      url: '',
    },
    {
      postingId: 'expired-now',
      title: 'Expired Role',
      place: 'Remote',
      department: 'Engineering',
      workplace: 'Remote',
      postedAt: new Date(now - 5 * dayMs).toISOString(),
      closesAt: new Date(now - hourMs).toISOString(),
      pay: '',
      url: `${boardUrl}/expired-now`,
    },
  ];

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const inserted = yield* BoardOpenings.replaceBoardOpenings(db, {
        organizationId: orgA,
        board,
        boardUrl,
        companyName: 'Alpha',
        openings: manyOpenings,
        checkedAt: new Date(now),
        now,
      });
      yield* BoardSummaries.saveBoardSummary(
        db,
        BoardSummaries.boardSummaryToRow(
          {
            id: 'ashby:alpha',
            boardUrl,
            totalOpenings: inserted,
            sweOpenings: inserted,
            newestPostedAt: new Date(now - hourMs).toISOString(),
            newestSweAt: new Date(now - hourMs).toISOString(),
            workplaces: ['Remote'],
            paySummary: '$220k',
            checkedAt: new Date(now).toISOString(),
          },
          orgA,
        ),
      );
      const page1 = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { mode: 'openings', pageSize: 10 },
        sampleDirectory,
        now,
      );
      const beforeExpirySearch = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { mode: 'openings', q: 'ExpiringLead' },
        sampleDirectory,
        now,
      );
      const laterCounts = yield* BoardOpenings.boardIndexCounts(db, orgA, now + 3 * hourMs);
      const laterPage = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { mode: 'openings', q: 'ExpiringLead' },
        sampleDirectory,
        now + 3 * hourMs,
      );
      return { inserted, page1, beforeExpirySearch, laterCounts, laterPage };
    }).pipe(Effect.provide(Jobs.JobsTest())),
  );

  expect(outcome.inserted).toBe(22);
  expect(outcome.page1.total).toBe(22);
  expect(outcome.page1.openings).toHaveLength(10);
  expect(outcome.beforeExpirySearch.total).toBe(1);
  // Role `swe-0` expires after `now + 2h` and disappears at read time from counts and search.
  expect(outcome.laterCounts.totalOpenings).toBe(21);
  expect(outcome.laterPage.total).toBe(0);
});

test('queryBoardOpenings marks duplicate company+title names non-unique across separate pages and filtered slices', async () => {
  const board = { provider: 'ashby' as const, eu: false, name: 'alpha', postingId: '' };
  const boardUrl = 'https://jobs.ashbyhq.com/alpha';
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* BoardOpenings.replaceBoardOpenings(db, {
        organizationId: orgA,
        board,
        boardUrl,
        companyName: 'Alpha',
        openings: [
          {
            postingId: 'dup-1',
            title: 'Software Engineer',
            place: 'Remote',
            department: 'Engineering',
            workplace: 'Remote',
            postedAt: new Date(now - hourMs).toISOString(),
            pay: '',
            url: `${boardUrl}/dup-1`,
          },
          {
            postingId: 'dup-2',
            title: 'Software Engineer',
            place: 'Austin',
            department: 'Engineering',
            workplace: 'Hybrid',
            postedAt: new Date(now - 2 * hourMs).toISOString(),
            pay: '',
            url: `${boardUrl}/dup-2`,
          },
          {
            postingId: 'uniq-1',
            title: 'Staff Security Engineer',
            place: 'Remote',
            department: 'Engineering',
            workplace: 'Remote',
            postedAt: new Date(now - 3 * hourMs).toISOString(),
            pay: '',
            url: `${boardUrl}/uniq-1`,
          },
        ],
        checkedAt: new Date(now),
        now,
      });
      const page0 = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { mode: 'openings', page: 0, pageSize: 1 },
        sampleDirectory,
        now,
      );
      const page1 = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { mode: 'openings', page: 1, pageSize: 1 },
        sampleDirectory,
        now,
      );
      const remoteOnly = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { mode: 'openings', workplace: 'Remote', pageSize: 10 },
        sampleDirectory,
        now,
      );
      return { page0, page1, remoteOnly };
    }).pipe(Effect.provide(Jobs.JobsTest())),
  );

  expect(outcome.page0.openings[0]).toMatchObject({
    id: 'dup-1',
    uniqueName: false,
    uniqueUrl: true,
  });
  expect(outcome.page1.openings[0]).toMatchObject({
    id: 'dup-2',
    uniqueName: false,
    uniqueUrl: true,
  });
  expect(
    outcome.remoteOnly.openings.map((item) => [item.id, item.uniqueName, item.uniqueUrl]),
  ).toEqual([
    ['dup-1', false, true],
    ['uniq-1', true, true],
  ]);
});
