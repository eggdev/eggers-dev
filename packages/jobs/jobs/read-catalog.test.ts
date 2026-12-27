import { expect, test } from 'bun:test';

import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { setSourceServer } from '@repo/jobs/commands/set-source.server';
import * as Sources from '@repo/jobs/contract/sources';
import * as CatalogToggle from '@repo/jobs/jobs/catalog-toggle';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as BoardOpeningsSearch from '@repo/jobs/repo/board-openings-search';
import * as BoardSummaries from '@repo/jobs/repo/board-summaries';
import * as SourcesModule from '@repo/jobs/repo/sources';
import * as CatalogModule from '@repo/jobs/service/catalog';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import type { FakePosting } from '@repo/jobs/testing/fixtures';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as JobRunner from '@repo/sync/runtime/job-runner.server';
import * as DatabaseModule from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import { Effect, Stream } from 'effect';

const frontend: FakePosting = {
  id: '501',
  title: 'Senior Frontend Engineer',
  place: 'Remote',
  html: '<p>Build the booking screens.</p>',
};
const sales: FakePosting = {
  id: '502',
  title: 'Account Executive',
  place: 'Remote',
  html: '<p>Sell the booking screens.</p>',
};

/** An invented catalog of `count` Greenhouse boards, two Lever boards and one Ashby board. */
function inventedCatalog(count: number) {
  const lines = [
    '# An invented catalog for a test.',
    ...globalThis.Array.from(
      { length: count },
      (_, index) => `greenhouse\tboard${String(index).padStart(3, '0')}\tBoard ${index}`,
    ),
    'lever\tottermile\tOttermile',
    'lever\tbrambleway\tBrambleway',
    'ashby\tQuillfeather\tQuillfeather',
  ];
  return CatalogModule.catalogOf(lines.join('\n'));
}

function answerAll(boards: ReturnType<typeof Jobs.fakeBoards>, count: number) {
  for (let index = 0; index < count; index += 1) {
    const name = `board${String(index).padStart(3, '0')}`;
    boards.answer(
      `https://boards.greenhouse.io/${name}`,
      Fixtures.greenhouseJson(name, [{ ...frontend, id: String(1000 + index) }, sales]),
    );
  }
  boards.answer(
    'https://jobs.lever.co/ottermile',
    Fixtures.leverJson('ottermile', [frontend, sales]),
  );
  boards.answer('https://jobs.lever.co/brambleway', Fixtures.leverJson('brambleway', [sales]));
  boards.answer(
    'https://jobs.ashbyhq.com/Quillfeather',
    Fixtures.ashbyJson('Quillfeather', [frontend]),
  );
}

const totalReads = (boards: ReturnType<typeof Jobs.fakeBoards>) =>
  [...boards.reads.values()].reduce((sum, count) => sum + count, 0);

test('the catalog reads 50 boards a run, 4 at once at most, each board once a day, and starts again after a day', async () => {
  const boards = Jobs.fakeBoards('3 millis');
  const count = 117;
  answerAll(boards, count);
  const sources = { ...Jobs.noSources(), catalog: inventedCatalog(count) };
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.prefer({ titleWords: ['frontend engineer'], remote: true });
      const perRun: number[] = [];
      for (let run = 0; run < 4; run += 1) {
        const before = totalReads(boards);
        yield* Discovery.runOnce(ReadCatalog.readCatalog);
        perRun.push(totalReads(boards) - before);
      }
      const afterDay = yield* Discovery.sourceRow('catalog');
      const { jobs } = yield* Discovery.stored;
      const onceEach = [...boards.reads.values()].every((reads) => reads === 1);
      // A day later, the read starts over from the first board.
      yield* SourcesModule.saveSource(yield* DatabaseModule.Database, {
        ...afterDay,
        cycleStartedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      });
      const before = totalReads(boards);
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      const nextDay = {
        reads: totalReads(boards) - before,
        row: yield* Discovery.sourceRow('catalog'),
      };
      return { perRun, afterDay, jobs, nextDay, onceEach };
    }).pipe(Effect.provide(Jobs.JobsTest(boards, undefined, sources))),
  );
  // 120 boards: 50, 50, 20, then nothing until the day is over.
  expect(result.perRun).toEqual([50, 50, 20, 0]);
  expect(Math.max(...result.perRun)).toBeLessThanOrEqual(Sources.sourceLimits.catalogBoardsPerRun);
  expect(boards.peak.atOnce).toBeLessThanOrEqual(4);
  expect(result.onceEach).toBe(true);
  expect(result.afterDay).toMatchObject({
    cursor: ReadCatalog.doneCursor,
    progress: 120,
    total: 120,
    problem: '',
  });
  // Only the postings that suit become jobs, each with the catalog's company name.
  expect(result.jobs).toHaveLength(count + 2);
  expect(
    result.jobs.every(
      (job) => job.foundBy === 'catalog' && job.title === 'Senior Frontend Engineer',
    ),
  ).toBe(true);
  expect(result.jobs.find((job) => job.postingKey === 'ashby:quillfeather:501')?.company).toBe(
    'Quillfeather',
  );
  expect(result.nextDay.reads).toBe(50);
  expect(result.nextDay.row.progress).toBe(50);
}, 30_000);

test('the catalog skips a watched board, reads nothing without title words or when off, and a deleted job stays gone', async () => {
  const boards = Jobs.fakeBoards();
  answerAll(boards, 2);
  const sources = { ...Jobs.noSources(), catalog: inventedCatalog(2) };
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      const withoutWords = totalReads(boards);
      yield* Discovery.prefer({ titleWords: ['frontend engineer'] });
      yield* Discovery.act(setSourceServer, {
        id: 'catalog',
        enabled: false,
        at: Discovery.nextAt(),
      });
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      const whenOff = totalReads(boards);
      yield* Discovery.act(setSourceServer, {
        id: 'catalog',
        enabled: true,
        at: Discovery.nextAt(),
      });
      yield* Discovery.act(addCompanyServer, {
        id: 'c1',
        name: 'Board Zero',
        boardUrl: 'https://boards.greenhouse.io/board000',
        at: Discovery.nextAt(),
      });
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      const { jobs: first } = yield* Discovery.stored;
      const ottermile = first.find((job) => job.postingKey === 'lever:ottermile:501');
      yield* Discovery.act(deleteJobServer, { id: ottermile?.id ?? '' });
      const row = yield* Discovery.sourceRow('catalog');
      yield* SourcesModule.saveSource(yield* DatabaseModule.Database, {
        ...row,
        cycleStartedAt: new Date(0),
      });
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      return { withoutWords, whenOff, first, after: (yield* Discovery.stored).jobs, row };
    }).pipe(Effect.provide(Jobs.JobsTest(boards, undefined, sources))),
  );
  expect(result.withoutWords).toBe(0);
  expect(result.whenOff).toBe(0);
  expect(boards.reads.get('greenhouse:board000')).toBeUndefined();
  expect(result.row.total).toBe(4);
  expect(result.first.map((job) => job.postingKey).toSorted()).toEqual([
    'ashby:quillfeather:501',
    'greenhouse:board001:1001',
    'lever:ottermile:501',
  ]);
  expect(result.after.map((job) => job.postingKey)).not.toContain('lever:ottermile:501');
}, 30_000);

test('a catalog posting that left its board is no longer listed, and watching its company makes its jobs the hourly pull’s', async () => {
  const boards = Jobs.fakeBoards();
  const quill = 'https://jobs.ashbyhq.com/Quillfeather';
  boards.answer(quill, Fixtures.ashbyJson('Quillfeather', [frontend, { ...frontend, id: '503' }]));
  const catalog = CatalogModule.catalogOf('ashby\tQuillfeather\tQuillfeather');
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.prefer({ titleWords: ['frontend engineer'] });
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      boards.answer(quill, Fixtures.ashbyJson('Quillfeather', [frontend]));
      const row = yield* Discovery.sourceRow('catalog');
      yield* SourcesModule.saveSource(yield* DatabaseModule.Database, {
        ...row,
        cycleStartedAt: new Date(0),
      });
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      const { jobs: gone } = yield* Discovery.stored;
      // "Watch Quillfeather" on the job adds the company with the board of its link.
      yield* Discovery.act(addCompanyServer, {
        id: 'c9',
        name: 'Quillfeather',
        boardUrl: quill,
        at: Discovery.nextAt(),
      });
      yield* JobRunner.runDueJobs([PullBoards.pullBoards]);
      return { gone, watched: (yield* Discovery.stored).jobs };
    }).pipe(Effect.provide(Jobs.JobsTest(boards, undefined, { ...Jobs.noSources(), catalog }))),
  );
  expect(result.gone.map((job) => [job.postingKey, job.listed]).toSorted()).toEqual([
    ['ashby:quillfeather:501', true],
    ['ashby:quillfeather:503', false],
  ]);
  const listed = result.watched.filter((job) => job.postingKey === 'ashby:quillfeather:501');
  expect(listed).toHaveLength(1);
  expect(listed[0]).toMatchObject({
    source: 'pull',
    foundBy: '',
    companyId: 'c9',
    company: 'Quillfeather',
  });
}, 30_000);

test('readCatalog validates Ashby posting heads before summarizing so uninspectable jobs cannot inflate counts', async () => {
  const boards = Jobs.fakeBoards();
  boards.answer('https://jobs.ashbyhq.com/0x', {
    jobs: [
      {
        id: 'swe-valid',
        title: 'Senior Software Engineer',
        department: 'Engineering',
        location: 'Remote',
        workplaceType: 'Remote',
        publishedAt: '2026-12-10T10:00:00Z',
        jobUrl: 'https://jobs.ashbyhq.com/0x/swe-valid',
      },
      {
        title: 'Staff Software Engineer',
        department: 'Engineering',
        location: 'Remote',
        publishedAt: '2026-12-11T10:00:00Z',
      },
    ],
  });
  const dirCatalog = CatalogModule.catalogOf('ashby\t0x\t0x');
  const rows = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.prefer({ titleWords: ['software engineer'] });
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      return yield* BoardSummaries.readBoardSummaries(yield* DatabaseModule.Database, 'org-test');
    }).pipe(
      Effect.provide(
        Jobs.JobsTest(boards, undefined, { ...Jobs.noSources(), catalog: dirCatalog }),
      ),
    ),
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    id: 'ashby:0x',
    totalOpenings: 1,
    sweOpenings: 1,
  });
}, 30_000);

test('readCatalog refreshes jobs_board_index counts and emits a BoardIndex change when an index row exists', async () => {
  const boards = Jobs.fakeBoards();
  boards.answer(
    'https://job-boards.greenhouse.io/adyen',
    Fixtures.greenhouseJson('Adyen', [frontend, sales]),
  );
  const dirCatalog = CatalogModule.catalogOf('greenhouse\tadyen\tAdyen');
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      yield* BoardOpenings.saveBoardIndex(
        db,
        BoardOpenings.blankBoardIndexRow('org-test', 100, new Date('2026-12-09T00:00:00Z')),
      );
      yield* Discovery.prefer({ titleWords: ['frontend engineer'] });
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      const index = yield* BoardOpenings.findBoardIndex(db, 'org-test');
      const pages = yield* Stream.runCollect(
        (yield* EventLogModule.EventLog).backlog('org-test', 0, new Set(['org:org-test'])),
      );
      const boardIndexEvents = pages
        .flatMap((page) => page.deltas)
        .filter((delta) => delta.changes.some((change) => change.model === 'BoardIndex'));
      return { index, boardIndexEvents };
    }).pipe(
      Effect.provide(
        Jobs.JobsTest(boards, undefined, { ...Jobs.noSources(), catalog: dirCatalog }),
      ),
    ),
  );
  expect(outcome.index).toMatchObject({
    indexedBoards: 1,
    totalOpenings: 2,
    sweOpenings: 1,
  });
  expect(outcome.boardIndexEvents.length).toBeGreaterThanOrEqual(1);
}, 30_000);

test('readCatalog reads Lever EU boards present in the default Catalog such as Quantinuum and indexes them', async () => {
  const defaultCatalog = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* CatalogModule.Catalog;
    }),
  );
  const quantinuum = defaultCatalog.find((entry) => entry.key === 'lever:eu:quantinuum');
  if (!quantinuum) {
    throw new Error('Expected lever:eu:quantinuum in default Catalog.');
  }
  const boards = Jobs.fakeBoards();
  boards.answer(
    'https://jobs.eu.lever.co/quantinuum',
    Fixtures.leverJson('quantinuum', [
      {
        id: 'q-catalog-1',
        title: 'Quantum Compiler Software Engineer',
        place: 'Cambridge, UK',
        html: '<p>Compile quantum circuits</p>',
      },
    ]),
  );

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      yield* BoardOpenings.saveBoardIndex(
        db,
        BoardOpenings.blankBoardIndexRow('org-test', 100, new Date('2026-12-09T00:00:00Z')),
      );
      yield* Discovery.prefer({ titleWords: ['quantum compiler'] });
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      const summaries = yield* BoardSummaries.readBoardSummaries(db, 'org-test');
      const index = yield* BoardOpenings.findBoardIndex(db, 'org-test');
      const searched = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        'org-test',
        { mode: 'openings', boardId: 'lever:eu:quantinuum' },
        [],
        Date.now(),
      );
      return { summaries, index, searched };
    }).pipe(
      Effect.provide(
        Jobs.JobsTest(boards, undefined, { ...Jobs.noSources(), catalog: [quantinuum] }),
      ),
    ),
  );

  expect(outcome.summaries).toMatchObject([
    { id: 'lever:eu:quantinuum', totalOpenings: 1, sweOpenings: 1 },
  ]);
  expect(outcome.index).toMatchObject({ indexedBoards: 1, totalOpenings: 1, sweOpenings: 1 });
  expect(outcome.searched.openings.map((item) => [item.boardId, item.id])).toEqual([
    ['lever:eu:quantinuum', 'q-catalog-1'],
  ]);
}, 30_000);

test('catalogToggleParts does not count unlisted or relisted jobs as newly added', async () => {
  const boards = Jobs.fakeBoards();
  boards.answer(
    'https://job-boards.greenhouse.io/adyen',
    Fixtures.greenhouseJson('Adyen', [frontend]),
  );
  const dirCatalog = CatalogModule.catalogOf('greenhouse\tadyen\tAdyen');
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      yield* Discovery.prefer({ titleWords: ['frontend engineer'] });
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      const emptyScreening = {
        quickFits: new Map(),
        hardStoppedKeys: new Set<string>(),
        rejectedKeys: new Set<string>(),
        deferredKeys: new Set<string>(),
        screenedRows: [],
        screenedCount: 0,
      };
      const unlistAdded = yield* CatalogToggle.catalogToggleParts({
        db,
        organizationId: Discovery.org,
        prefix: 'greenhouse:adyen:',
        key: 'catalog-toggle:unlist',
        kept: [],
        onBoard: new Set<string>(),
        screening: emptyScreening,
        at: new Date('2026-12-10T00:00:00Z'),
      });
      const afterUnlist = (yield* Discovery.stored).jobs[0];
      const relistAdded = yield* CatalogToggle.catalogToggleParts({
        db,
        organizationId: Discovery.org,
        prefix: 'greenhouse:adyen:',
        key: 'catalog-toggle:relist',
        kept: [],
        onBoard: new Set(['greenhouse:adyen:501']),
        screening: emptyScreening,
        at: new Date('2026-12-11T00:00:00Z'),
      });
      const afterRelist = (yield* Discovery.stored).jobs[0];
      return { unlistAdded, afterUnlist, relistAdded, afterRelist };
    }).pipe(
      Effect.provide(
        Jobs.JobsTest(boards, undefined, { ...Jobs.noSources(), catalog: dirCatalog }),
      ),
    ),
  );
  expect(outcome.unlistAdded).toBe(0);
  expect(outcome.afterUnlist?.listed).toBe(false);
  expect(outcome.relistAdded).toBe(0);
  expect(outcome.afterRelist?.listed).toBe(true);
  expect(outcome.afterRelist?.repostCount).toBe(1);
});
