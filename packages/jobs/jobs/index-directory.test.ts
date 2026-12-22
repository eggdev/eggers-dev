import { expect, test } from 'bun:test';

import { indexDirectoryServer } from '@repo/jobs/commands/index-directory.server';
import * as BoardIndex from '@repo/jobs/contract/board-index';
import * as IndexDirectory from '@repo/jobs/jobs/index-directory';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as BoardOpeningsSearch from '@repo/jobs/repo/board-openings-search';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import * as JobBoardsModule from '@repo/jobs/service/job-boards';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as JobRunner from '@repo/sync/runtime/job-runner.server';
import * as DatabaseModule from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import { Effect, Fiber, Layer, Stream } from 'effect';

function inventedDirectory(greenhouseCount: number): ReadonlyArray<DirectoryBoard> {
  const companies = [
    ...globalThis.Array.from(
      { length: greenhouseCount },
      (_, i) =>
        `Company ${String(i).padStart(3, '0')}\tco${String(i).padStart(3, '0')}.example\tboard\tgreenhouse\tco${String(i).padStart(3, '0')}\thttps://job-boards.greenhouse.io/co${String(i).padStart(3, '0')}`,
    ),
    'Otter\totter.example\tboard\tlever\totter\thttps://jobs.lever.co/otter',
    'Quill\tquill.example\tboard\tashby\tquill\thttps://jobs.ashbyhq.com/quill',
  ];
  return DirectoryBoards.directoryBoardsOf(companies.join('\n'), '');
}

function answerDirectory(boards: ReturnType<typeof Jobs.fakeBoards>, greenhouseCount: number) {
  for (let i = 0; i < greenhouseCount; i += 1) {
    const slug = `co${String(i).padStart(3, '0')}`;
    boards.answer(
      `https://job-boards.greenhouse.io/${slug}`,
      Fixtures.greenhouseJson(`Company ${String(i).padStart(3, '0')}`, [
        {
          id: `${1000 + i}`,
          title: 'Senior Software Engineer',
          place: 'Remote',
          html: '<p>Full HTML body that the indexer skips decoding.</p>',
        },
        {
          id: `${2000 + i}`,
          title: 'Account Executive',
          place: 'New York',
          html: '<p>Sales copy.</p>',
        },
      ]),
    );
  }
  boards.answer(
    'https://jobs.lever.co/otter',
    Fixtures.leverJson('otter', [
      {
        id: 'l-1',
        title: 'Staff Infrastructure Engineer',
        place: 'Remote',
        html: '<p>Lever job</p>',
      },
    ]),
  );
  boards.answer(
    'https://jobs.ashbyhq.com/quill',
    Fixtures.ashbyJson('Quill', [
      {
        id: 'a-1',
        title: 'Product Designer',
        place: 'Hybrid',
        html: '<p>Ashby job</p>',
      },
    ]),
  );
}

const totalReads = (boards: ReturnType<typeof Jobs.fakeBoards>) =>
  [...boards.reads.values()].reduce((sum, count) => sum + count, 0);

test('indexDirectory sweeps 40 boards/batch with bounded concurrency, works without titleWords, and writes zero jobs_jobs rows', async () => {
  const boards = Jobs.fakeBoards('3 millis');
  const greenhouseCount = 53;
  answerDirectory(boards, greenhouseCount);
  const directory = inventedDirectory(greenhouseCount);
  const sources = { ...Jobs.noSources(), directory };

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      // Triggering via command without any saved `titleWords` starts a run and ignores duplicates within 15m.
      yield* Discovery.act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      const firstStart = yield* BoardOpenings.findBoardIndex(db, Discovery.org);
      yield* Discovery.act(indexDirectoryServer, { at: '2026-12-12T10:01:00.000Z' });
      const secondStart = yield* BoardOpenings.findBoardIndex(db, Discovery.org);

      // Due outbox job runs batch 1 (40 boards) and schedules batch 2 with a 10s delay.
      yield* JobRunner.runDueJobs([IndexDirectory.indexDirectoryBoards]);
      const afterBatch1Reads = totalReads(boards);
      const afterBatch1 = yield* BoardOpenings.findBoardIndex(db, Discovery.org);

      // Immediate due sweep respects the 10s delay; explicit batch 2 finishes the remaining 15 boards.
      yield* JobRunner.runDueJobs([IndexDirectory.indexDirectoryBoards]);
      const dueDuringDelayReads = totalReads(boards) - afterBatch1Reads;
      yield* Discovery.runOnce(IndexDirectory.indexDirectoryBoards);
      const afterBatch2Reads = totalReads(boards) - afterBatch1Reads;
      const afterBatch2 = yield* BoardOpenings.findBoardIndex(db, Discovery.org);

      // Running schedule immediately after completion performs zero extra reads.
      yield* Discovery.runOnce(IndexDirectory.indexDirectoryOften.job);
      const afterIdleOftenReads = totalReads(boards);

      // Advancing past 24 hours allows a fresh sweep to run on the next schedule tick.
      if (afterBatch2) {
        yield* BoardOpenings.saveBoardIndex(db, {
          ...afterBatch2,
          cycleStartedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
        });
      }
      yield* Discovery.runOnce(IndexDirectory.indexDirectoryOften.job);
      const afterDayReads = totalReads(boards) - afterIdleOftenReads;

      const searched = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        Discovery.org,
        { mode: 'openings', q: 'Infrastructure', softwareOnly: true },
        directory,
        Date.now(),
      );
      const { jobs } = yield* Discovery.stored;
      return {
        firstStart,
        secondStart,
        afterBatch1Reads,
        afterBatch1,
        dueDuringDelayReads,
        afterBatch2Reads,
        afterBatch2,
        afterDayReads,
        searched,
        jobs,
      };
    }).pipe(Effect.provide(Jobs.JobsTest(boards, undefined, sources))),
  );

  expect(outcome.firstStart).toMatchObject({ running: true, problem: '' });
  expect(outcome.firstStart?.totalBoards).toBeGreaterThan(0);
  // Second command inside the stale window is a no-op (updatedAt unchanged).
  expect(outcome.secondStart?.updatedAt.getTime()).toBe(outcome.firstStart?.updatedAt.getTime());
  expect(outcome.afterBatch1Reads).toBe(BoardIndex.directoryIndexLimits.boardsPerRun);
  expect(boards.peak.atOnce).toBeLessThanOrEqual(4);
  expect(outcome.afterBatch1).toMatchObject({
    running: true,
    indexedBoards: 40,
    totalBoards: 55,
  });
  expect(outcome.dueDuringDelayReads).toBe(0);
  expect(outcome.afterBatch2Reads).toBe(15);
  expect(outcome.afterBatch2).toMatchObject({
    running: false,
    indexedBoards: 55,
    totalBoards: 55,
    // Greenhouse fixtures hardcode Account Executive + Senior Software Engineer in Engineering dept (both match SWE heuristics).
    totalOpenings: 53 * 2 + 2,
    problem: '',
  });
  expect(outcome.afterBatch2?.sweOpenings).toBeGreaterThanOrEqual(54);
  expect(outcome.afterBatch2?.cycleFinishedAt).not.toBeNull();
  expect(outcome.afterDayReads).toBe(BoardIndex.directoryIndexLimits.boardsPerRun);
  expect(outcome.searched.openings.map((o) => o.companyName)).toEqual(['Otter']);
  expect(outcome.jobs).toHaveLength(0);
}, 30_000);

test('indexDirectory records no-answer problem when every board in a batch fails', async () => {
  const boards = Jobs.fakeBoards();
  boards.fail('https://jobs.ashbyhq.com/downco', 'no-answer');
  const directory = DirectoryBoards.directoryBoardsOf(
    'DownCo\tdownco.example\tboard\tashby\tdownco\thttps://jobs.ashbyhq.com/downco',
    '',
  );

  const row = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      yield* Discovery.runOnce(IndexDirectory.indexDirectoryBoards);
      return yield* BoardOpenings.findBoardIndex(yield* DatabaseModule.Database, Discovery.org);
    }).pipe(Effect.provide(Jobs.JobsTest(boards, undefined, { ...Jobs.noSources(), directory }))),
  );

  expect(row).toMatchObject({
    running: false,
    indexedBoards: 0,
    totalBoards: 1,
    problem: 'no-answer',
  });
});

function deferredSignal() {
  let resolve!: () => void;
  const promise = new Promise<void>((_resolve) => {
    resolve = _resolve;
  });
  return { promise, resolve };
}

function pauseFirstBoardRead(
  boards: ReturnType<typeof Jobs.fakeBoards>,
  boardName: string,
  paused: { readonly resolve: () => void },
  release: { readonly promise: Promise<void> },
): typeof boards & { readonly layer: Layer.Layer<JobBoardsModule.JobBoards> } {
  let hits = 0;
  return {
    ...boards,
    layer: Layer.unwrap(
      Effect.gen(function* () {
        const inner = yield* JobBoardsModule.JobBoards;
        return Layer.succeed(JobBoardsModule.JobBoards)({
          readBoard: (board, keep) => {
            if (board.name === boardName) {
              hits += 1;
              if (hits === 1) {
                paused.resolve();
                return Effect.promise(() => release.promise).pipe(
                  Effect.andThen(inner.readBoard(board, keep)),
                );
              }
            }
            return inner.readBoard(board, keep);
          },
          readPosting: inner.readPosting,
        });
      }).pipe(Effect.provide(boards.layer)),
    ),
  };
}

function setupGreenhouseDirectory(
  boards: ReturnType<typeof Jobs.fakeBoards>,
  prefix: string,
  count: number,
) {
  const lines = globalThis.Array.from({ length: count }, (_, i) => {
    const slug = `${prefix}${String(i).padStart(2, '0')}`;
    boards.answer(
      `https://job-boards.greenhouse.io/${slug}`,
      Fixtures.greenhouseJson(slug, [
        { id: `${i}`, title: 'Software Engineer', place: 'Remote', html: '<p>SWE</p>' },
      ]),
    );
    return `${slug}\t${slug}.example\tboard\tgreenhouse\t${slug}\thttps://job-boards.greenhouse.io/${slug}`;
  });
  return DirectoryBoards.directoryBoardsOf(lines.join('\n'), '');
}

test('two overlapping indexDirectory workers cannot regress a finished ~done cycle back to batch 1 cursor', async () => {
  const boards = Jobs.fakeBoards();
  const directory = setupGreenhouseDirectory(boards, 'co', 41);
  const workerAPaused = deferredSignal();
  const releaseWorkerA = deferredSignal();
  const raceBoards = pauseFirstBoardRead(boards, 'co39', workerAPaused, releaseWorkerA);

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      yield* Discovery.act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      const workerAFiber = yield* Effect.forkChild(
        Discovery.runOnce(IndexDirectory.indexDirectoryBoards, 'worker-a'),
      );
      yield* Effect.promise(() => workerAPaused.promise);

      // Worker B completes both batches while Worker A is paused at the end of batch 1.
      yield* Discovery.runOnce(IndexDirectory.indexDirectoryBoards, 'worker-b-1');
      yield* Discovery.runOnce(IndexDirectory.indexDirectoryBoards, 'worker-b-2');
      const midRow = yield* BoardOpenings.findBoardIndex(db, Discovery.org);

      releaseWorkerA.resolve();
      yield* Fiber.join(workerAFiber);

      const finalRow = yield* BoardOpenings.findBoardIndex(db, Discovery.org);
      const readsBeforeIdle = totalReads(boards);
      yield* Discovery.runOnce(IndexDirectory.indexDirectoryBoards, 'post-race-idle');
      const postRaceReads = totalReads(boards) - readsBeforeIdle;
      return { midRow, finalRow, postRaceReads };
    }).pipe(
      Effect.provide(Jobs.JobsTest(raceBoards, undefined, { ...Jobs.noSources(), directory })),
    ),
  );

  expect(outcome.midRow).toMatchObject({ cursor: '~done', running: false, indexedBoards: 41 });
  expect(outcome.finalRow).toMatchObject({
    cursor: '~done',
    running: false,
    indexedBoards: 41,
    problem: '',
  });
  expect(outcome.finalRow?.updatedAt.getTime()).toBe(outcome.midRow?.updatedAt.getTime());
  expect(outcome.postRaceReads).toBe(0);
}, 30_000);

test('bundledDirectoryBoards includes Lever EU boards such as Quantinuum and indexes them', async () => {
  const quantinuum = DirectoryBoards.getBundledDirectoryBoards().find(
    (entry) => entry.company === 'Quantinuum',
  );
  expect(quantinuum).toMatchObject({
    key: 'lever:eu:quantinuum',
    board: { provider: 'lever', name: 'quantinuum', eu: true, postingId: '' },
  });
  if (!quantinuum) {
    throw new Error('Expected Quantinuum in bundledDirectoryBoards.');
  }
  const boards = Jobs.fakeBoards();
  boards.answer(
    'https://jobs.eu.lever.co/quantinuum',
    Fixtures.leverJson('quantinuum', [
      {
        id: 'q-1',
        title: 'Quantum Systems Software Engineer',
        place: 'Cambridge, UK',
        html: '<p>Quantum software</p>',
      },
    ]),
  );

  const searched = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      yield* Discovery.act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      yield* Discovery.runOnce(IndexDirectory.indexDirectoryBoards, 'lever-eu-run');
      return yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        Discovery.org,
        { mode: 'openings', q: 'Quantum' },
        [quantinuum],
        Date.now(),
      );
    }).pipe(
      Effect.provide(
        Jobs.JobsTest(boards, undefined, { ...Jobs.noSources(), directory: [quantinuum] }),
      ),
    ),
  );

  expect(searched.openings.map((o) => [o.boardId, o.companyName, o.id])).toEqual([
    ['lever:eu:quantinuum', 'Quantinuum', 'q-1'],
  ]);
});

test('indexDirectory publishes one update after the last read in a batch returns', async () => {
  const boards = Jobs.fakeBoards();
  const directory = setupGreenhouseDirectory(boards, 'mid', 4);
  const fourthPaused = deferredSignal();
  const releaseFourth = deferredSignal();
  const pausedBoards = pauseFirstBoardRead(boards, 'mid03', fourthPaused, releaseFourth);

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      const log = yield* EventLogModule.EventLog;
      yield* Discovery.act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      const fiber = yield* Effect.forkChild(
        Discovery.runOnce(IndexDirectory.indexDirectoryBoards, 'mid-batch-run'),
      );
      yield* Effect.promise(() => fourthPaused.promise);
      const midIndex = yield* BoardOpenings.findBoardIndex(db, Discovery.org);
      const midSearch = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        Discovery.org,
        { mode: 'openings' },
        directory,
        Date.now(),
      );
      const pages = yield* Stream.runCollect(
        log.backlog(Discovery.org, 0, new Set([`org:${Discovery.org}`])),
      );
      const midDeltas = pages.flatMap((p) => p.deltas).flatMap((d) => d.changes);
      const midHead = yield* log.head(Discovery.org);
      releaseFourth.resolve();
      yield* Fiber.join(fiber);
      const finalIndex = yield* BoardOpenings.findBoardIndex(db, Discovery.org);
      const finalPages = yield* Stream.runCollect(
        log.backlog(Discovery.org, midHead, new Set([`org:${Discovery.org}`])),
      );
      const finalDeltas = finalPages.flatMap((page) => page.deltas);
      return { midIndex, midSearch, midDeltas, finalIndex, finalDeltas };
    }).pipe(
      Effect.provide(Jobs.JobsTest(pausedBoards, undefined, { ...Jobs.noSources(), directory })),
    ),
  );

  expect(outcome.midSearch.total).toBe(0);
  expect(outcome.midIndex).toMatchObject({
    running: true,
    indexedBoards: 0,
    totalOpenings: 0,
    sweOpenings: 0,
  });
  expect(
    outcome.midDeltas.some(
      (c) => c.model === 'BoardIndex' && c.action === 'upsert' && c.data?.['totalOpenings'] === 3,
    ),
  ).toBe(false);
  expect(outcome.finalDeltas).toHaveLength(1);
  expect(outcome.finalDeltas[0]?.changes).toEqual([
    expect.objectContaining({
      model: 'BoardIndex',
      data: expect.objectContaining({ totalOpenings: 4 }),
    }),
    expect.objectContaining({
      model: 'StudioPulse',
      data: expect.objectContaining({ boardsRev: 2 }),
    }),
  ]);
  expect(outcome.finalIndex).toMatchObject({
    running: false,
    indexedBoards: 4,
    totalOpenings: 4,
    sweOpenings: 4,
  });
});
