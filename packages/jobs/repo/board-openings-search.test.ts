import { expect, test } from 'bun:test';

import * as BoardSearch from '@repo/jobs/contract/board-search';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as BoardOpeningsSearch from '@repo/jobs/repo/board-openings-search';
import * as BoardSummaries from '@repo/jobs/repo/board-summaries';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';

const orgA = 'org-alpha';
const orgB = 'org-beta';
const now = Date.parse('2026-12-12T12:00:00.000Z');
const hourMs = 3_600_000;
const dayMs = 86_400_000;

const sampleDirectory: ReadonlyArray<DirectoryBoard> = DirectoryBoards.directoryBoardsOf(
  [
    'alpha\talpha.example\tboard\tashby\talpha\thttps://jobs.ashbyhq.com/alpha',
    'beta\tbeta.example\tboard\tgreenhouse\tbeta\thttps://job-boards.greenhouse.io/beta',
    'gamma\tgamma.example\tboard\tlever\tgamma\thttps://jobs.lever.co/gamma',
  ].join('\n'),
  [
    'alpha.example\tstartup\t45\tSan Francisco, CA\tAI Infrastructure',
    'beta.example\tgrowth\t320\tNew York, NY\tDeveloper Tools',
  ].join('\n'),
);

test('search filters, LIKE escaping, metadata search, unknown sizes, pay sort, and pre-migration summary exclusion work accurately', async () => {
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* BoardOpenings.replaceBoardOpenings(db, {
        organizationId: orgA,
        board: { provider: 'ashby', eu: false, name: 'alpha', postingId: '' },
        boardUrl: 'https://jobs.ashbyhq.com/alpha',
        companyName: 'Alpha',
        openings: [
          {
            postingId: 'a-1',
            title: 'Staff 100%_Builder Engineer',
            place: 'Remote, US',
            department: 'Platform_v2',
            workplace: 'Remote',
            postedAt: new Date(now - 10 * dayMs).toISOString(),
            pay: '$240k',
            url: 'https://jobs.ashbyhq.com/alpha/a-1',
          },
          {
            postingId: 'a-2',
            title: 'Future Timestamp Glitch Engineer',
            place: 'Remote',
            department: 'Engineering',
            workplace: 'Remote',
            postedAt: new Date(now + dayMs).toISOString(),
            pay: '$300k',
            url: 'https://jobs.ashbyhq.com/alpha/a-2',
          },
        ],
        checkedAt: new Date(now),
        now,
      });
      yield* BoardSummaries.saveBoardSummary(
        db,
        BoardSummaries.boardSummaryToRow(
          {
            id: 'ashby:alpha',
            boardUrl: 'https://jobs.ashbyhq.com/alpha',
            totalOpenings: 2,
            sweOpenings: 2,
            newestPostedAt: new Date(now - 10 * dayMs).toISOString(),
            newestSweAt: new Date(now - 10 * dayMs).toISOString(),
            workplaces: ['Remote'],
            paySummary: '$240k',
            checkedAt: new Date(now).toISOString(),
          },
          orgA,
        ),
      );
      yield* BoardOpenings.replaceBoardOpenings(db, {
        organizationId: orgA,
        board: { provider: 'ashby', eu: false, name: 'customco', postingId: '' },
        boardUrl: 'https://jobs.ashbyhq.com/customco',
        companyName: 'CustomCo',
        openings: [
          {
            postingId: 'c-1',
            title: 'Backend Engineer',
            place: 'Austin',
            department: 'Engineering',
            workplace: 'Hybrid',
            postedAt: new Date(now - 2 * dayMs).toISOString(),
            pay: '185,000 USD',
            url: 'https://jobs.ashbyhq.com/customco/c-1',
          },
          {
            postingId: 'c-2',
            title: 'Operations Coordinator',
            place: 'Austin',
            department: 'Ops',
            workplace: 'On-site',
            postedAt: new Date(now - 2 * dayMs).toISOString(),
            pay: '',
            url: 'https://jobs.ashbyhq.com/customco/c-2',
          },
        ],
        checkedAt: new Date(now),
        now,
      });
      yield* BoardSummaries.saveBoardSummary(
        db,
        BoardSummaries.boardSummaryToRow(
          {
            id: 'ashby:customco',
            boardUrl: 'https://jobs.ashbyhq.com/customco',
            totalOpenings: 2,
            sweOpenings: 1,
            newestPostedAt: new Date(now - 2 * dayMs).toISOString(),
            newestSweAt: new Date(now - 2 * dayMs).toISOString(),
            workplaces: ['Hybrid', 'On-site'],
            paySummary: '185,000 USD',
            checkedAt: new Date(now).toISOString(),
          },
          orgA,
        ),
      );
      // Pre-migration summary with totalOpenings > 0 and NO rows in `jobs_board_openings`.
      yield* BoardSummaries.saveBoardSummary(
        db,
        BoardSummaries.boardSummaryToRow(
          {
            id: 'greenhouse:beta',
            boardUrl: 'https://job-boards.greenhouse.io/beta',
            totalOpenings: 5,
            sweOpenings: 4,
            newestPostedAt: new Date(now - dayMs).toISOString(),
            newestSweAt: new Date(now - dayMs).toISOString(),
            workplaces: ['Remote'],
            paySummary: '',
            checkedAt: new Date(now).toISOString(),
          },
          orgA,
        ),
      );
      // Indexed zero-opening summary MUST stay in `indexedBoardIds` and `indexedBoards`.
      yield* BoardSummaries.saveBoardSummary(
        db,
        BoardSummaries.boardSummaryToRow(
          {
            id: 'lever:gamma',
            boardUrl: 'https://jobs.lever.co/gamma',
            totalOpenings: 0,
            sweOpenings: 0,
            newestPostedAt: '',
            newestSweAt: '',
            workplaces: [],
            paySummary: '',
            checkedAt: new Date(now).toISOString(),
          },
          orgA,
        ),
      );

      const likeExact = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { q: '100%_Builder infrastructure' },
        sampleDirectory,
        now,
      );
      const likeFalsePositive = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { q: '1000XBuilder' },
        sampleDirectory,
        now,
      );
      const fresh14d = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { posted: '14d', workplace: 'Remote' },
        sampleDirectory,
        now,
      );
      const unknownSize = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { size: 'unknown', hasPay: true },
        sampleDirectory,
        now,
      );
      const paySorted = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { sort: 'pay', dir: 'desc', pageSize: 10 },
        sampleDirectory,
        now,
      );
      const companyMatches = yield* BoardOpeningsSearch.queryBoardCompanyMatches(
        db,
        orgA,
        { mode: 'companies' },
        sampleDirectory,
        now,
      );
      const counts = yield* BoardOpenings.boardIndexCounts(db, orgA, now);
      return {
        likeExact,
        likeFalsePositive,
        fresh14d,
        unknownSize,
        paySorted,
        companyMatches,
        counts,
      };
    }).pipe(Effect.provide(Jobs.JobsTest())),
  );

  expect(outcome.likeExact.openings.map((o) => o.id)).toEqual(['a-1']);
  expect(outcome.likeFalsePositive.total).toBe(0);
  expect(outcome.fresh14d.openings.map((o) => o.id)).toEqual(['a-1']);
  expect(outcome.unknownSize.openings.map((o) => o.id)).toEqual(['c-1']);
  expect(outcome.paySorted.openings.map((o) => o.id)).toEqual(['a-2', 'a-1', 'c-1', 'c-2']);
  expect(outcome.counts.indexedBoards).toBe(3);
  expect(outcome.companyMatches.indexedBoards).toBe(3);
  expect(outcome.companyMatches.indexedBoardIds.toSorted()).toEqual([
    'ashby:alpha',
    'ashby:customco',
    'lever:gamma',
  ]);
});

test('queryBoardCompanyMatches enforces single-opening conjunction, caps top-3 samples, and isolates tenants', async () => {
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* BoardOpenings.replaceBoardOpenings(db, {
        organizationId: orgA,
        board: { provider: 'ashby', eu: false, name: 'alpha', postingId: '' },
        boardUrl: 'https://jobs.ashbyhq.com/alpha',
        companyName: 'Alpha',
        openings: [
          {
            postingId: 'sales-remote',
            title: 'Account Executive',
            place: 'Remote',
            department: 'Sales',
            workplace: 'Remote',
            postedAt: new Date(now - hourMs).toISOString(),
            pay: '$150k',
            url: 'https://jobs.ashbyhq.com/alpha/sales-remote',
          },
          {
            postingId: 'swe-onsite',
            title: 'Systems Engineer',
            place: 'San Francisco',
            department: 'Engineering',
            workplace: 'On-site',
            postedAt: new Date(now - hourMs).toISOString(),
            pay: '$220k',
            url: 'https://jobs.ashbyhq.com/alpha/swe-onsite',
          },
        ],
        checkedAt: new Date(now),
        now,
      });
      yield* BoardOpenings.replaceBoardOpenings(db, {
        organizationId: orgA,
        board: { provider: 'greenhouse', eu: false, name: 'beta', postingId: '' },
        boardUrl: 'https://job-boards.greenhouse.io/beta',
        companyName: 'Beta',
        openings: globalThis.Array.from({ length: 4 }, (_, i) => ({
          postingId: `b-${i}`,
          title: `Remote Software Engineer ${i}`,
          place: 'Remote',
          department: 'Engineering',
          workplace: 'Remote',
          postedAt: new Date(now - (i + 1) * dayMs).toISOString(),
          pay: '',
          url: `https://job-boards.greenhouse.io/beta/jobs/b-${i}`,
        })),
        checkedAt: new Date(now),
        now,
      });
      yield* BoardOpenings.replaceBoardOpenings(db, {
        organizationId: orgB,
        board: { provider: 'lever', eu: false, name: 'gamma', postingId: '' },
        boardUrl: 'https://jobs.lever.co/gamma',
        companyName: 'Gamma Secret',
        openings: [
          {
            postingId: 'g-1',
            title: 'Remote Software Engineer',
            place: 'Remote',
            department: 'Engineering',
            workplace: 'Remote',
            postedAt: new Date(now - hourMs).toISOString(),
            pay: '$299k',
            url: 'https://jobs.lever.co/gamma/g-1',
          },
        ],
        checkedAt: new Date(now),
        now,
      });
      yield* BoardOpenings.saveBoardIndex(db, {
        id: 'directory',
        organizationId: orgB,
        enabled: true,
        running: false,
        cursor: '',
        indexedBoards: 1,
        totalBoards: 3,
        totalOpenings: 1,
        sweOpenings: 1,
        lastRunAt: new Date(now),
        cycleStartedAt: new Date(now),
        cycleFinishedAt: null,
        problem: '',
        updatedAt: new Date(now),
      });

      const matchesA = yield* BoardOpeningsSearch.queryBoardCompanyMatches(
        db,
        orgA,
        { mode: 'companies', softwareOnly: true, workplace: 'Remote' },
        sampleDirectory,
        now,
      );
      const searchA = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { q: 'Gamma Secret' },
        sampleDirectory,
        now,
      );
      const indexA = yield* BoardOpenings.findBoardIndex(db, orgA);
      const indexB = yield* BoardOpenings.findBoardIndex(db, orgB);
      return { matchesA, searchA, indexA, indexB };
    }).pipe(Effect.provide(Jobs.JobsTest())),
  );

  expect(outcome.matchesA.totalMatchingOpenings).toBe(4);
  expect(outcome.matchesA.matches).toHaveLength(1);
  expect(outcome.matchesA.matches[0]).toMatchObject({
    boardId: 'greenhouse:beta',
    matchingCount: 4,
    matchingSweCount: 4,
    workplaces: ['Remote'],
  });
  expect(outcome.matchesA.matches[0]?.sampleOpenings.map((s) => s.id)).toEqual([
    'b-0',
    'b-1',
    'b-2',
  ]);
  expect(outcome.searchA.total).toBe(0);
  expect(outcome.searchA.nextCursor).toBeNull();
  expect(outcome.indexA).toBeUndefined();
  expect(outcome.indexB?.organizationId).toBe(orgB);
});

test('queryBoardOpenings paginates via nextCursor and cursor while keeping page fallback', async () => {
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* BoardOpenings.replaceBoardOpenings(db, {
        organizationId: orgA,
        board: { provider: 'greenhouse', eu: false, name: 'beta', postingId: '' },
        boardUrl: 'https://job-boards.greenhouse.io/beta',
        companyName: 'Beta',
        openings: globalThis.Array.from({ length: 5 }, (_, i) => ({
          postingId: `p-${i}`,
          title: `Engineer ${i}`,
          place: 'Remote',
          department: 'Engineering',
          workplace: 'Remote',
          postedAt: new Date(now - (i + 1) * hourMs).toISOString(),
          pay: '',
          url: `https://job-boards.greenhouse.io/beta/jobs/p-${i}`,
        })),
        checkedAt: new Date(now),
        now,
      });

      const page0 = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { pageSize: 2 },
        sampleDirectory,
        now,
      );
      const page1 = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { pageSize: 2, cursor: page0.nextCursor ?? undefined },
        sampleDirectory,
        now,
      );
      const page2 = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { pageSize: 2, cursor: page1.nextCursor ?? undefined },
        sampleDirectory,
        now,
      );
      const invalidCursor = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { pageSize: 2, cursor: '-1', page: 1 },
        sampleDirectory,
        now,
      );
      const exactBoundary = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { pageSize: 5 },
        sampleDirectory,
        now,
      );
      const noSizeMatch = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        orgA,
        { size: 'enterprise', pageSize: 2 },
        sampleDirectory,
        now,
      );
      return { page0, page1, page2, invalidCursor, exactBoundary, noSizeMatch };
    }).pipe(Effect.provide(Jobs.JobsTest())),
  );

  expect(outcome.page0.page).toBe(0);
  expect(outcome.page0.nextCursor).toBe('1');
  expect(outcome.page0.openings.map((o) => o.id)).toEqual(['p-0', 'p-1']);

  expect(outcome.page1.page).toBe(1);
  expect(outcome.page1.nextCursor).toBe('2');
  expect(outcome.page1.openings.map((o) => o.id)).toEqual(['p-2', 'p-3']);

  expect(outcome.page2.page).toBe(2);
  expect(outcome.page2.nextCursor).toBeNull();
  expect(outcome.page2.openings.map((o) => o.id)).toEqual(['p-4']);

  expect(outcome.invalidCursor.page).toBe(1);
  expect(outcome.invalidCursor.openings.map((o) => o.id)).toEqual(['p-2', 'p-3']);

  expect(outcome.exactBoundary.nextCursor).toBeNull();
  expect(outcome.noSizeMatch.nextCursor).toBeNull();
  expect(BoardSearch.searchParamsOf({ cursor: ' 2 ', pageSize: 25 }).toString()).toBe(
    'cursor=2&pageSize=25',
  );
  expect(BoardSearch.searchParamsOf({ cursor: '   ', page: 1 }).toString()).toBe('page=1');
});
