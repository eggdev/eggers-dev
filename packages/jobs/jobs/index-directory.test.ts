import { expect, test } from 'bun:test';

import { indexDirectoryServer } from '@repo/jobs/commands/index-directory.server';
import { directoryIndexLimits } from '@repo/jobs/contract/board-index';
import { indexDirectoryBoards, indexDirectoryOften } from '@repo/jobs/jobs/index-directory';
import { findBoardIndex, saveBoardIndex } from '@repo/jobs/repo/board-openings';
import { queryBoardOpenings } from '@repo/jobs/repo/board-openings-search';
import { bundledDirectoryBoards, directoryBoardsOf } from '@repo/jobs/service/directory-boards';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { act, org, runOnce, stored } from '@repo/jobs/testing/discovery';
import { ashbyJson, greenhouseJson, leverJson } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards, noSources } from '@repo/jobs/testing/jobs';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import { Effect, Fiber, Layer, Stream } from 'effect';

function inventedDirectory(greenhouseCount: number): ReadonlyArray<DirectoryBoard> {
  const companies = [
    ...Array.from(
      { length: greenhouseCount },
      (_, i) =>
        `Company ${String(i).padStart(3, '0')}\tco${String(i).padStart(3, '0')}.example\tboard\tgreenhouse\tco${String(i).padStart(3, '0')}\thttps://job-boards.greenhouse.io/co${String(i).padStart(3, '0')}`,
    ),
    'Otter\totter.example\tboard\tlever\totter\thttps://jobs.lever.co/otter',
    'Quill\tquill.example\tboard\tashby\tquill\thttps://jobs.ashbyhq.com/quill',
  ];
  return directoryBoardsOf(companies.join('\n'), '');
}

function answerDirectory(boards: ReturnType<typeof fakeBoards>, greenhouseCount: number) {
  for (let i = 0; i < greenhouseCount; i += 1) {
    const slug = `co${String(i).padStart(3, '0')}`;
    boards.answer(
      `https://job-boards.greenhouse.io/${slug}`,
      greenhouseJson(`Company ${String(i).padStart(3, '0')}`, [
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
    leverJson('otter', [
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
    ashbyJson('Quill', [
      {
        id: 'a-1',
        title: 'Product Designer',
        place: 'Hybrid',
        html: '<p>Ashby job</p>',
      },
    ]),
  );
}

const totalReads = (boards: ReturnType<typeof fakeBoards>) =>
  [...boards.reads.values()].reduce((sum, count) => sum + count, 0);

test('indexDirectory sweeps 40 boards/batch with bounded concurrency, works without titleWords, and writes zero jobs_jobs rows', async () => {
  const boards = fakeBoards('3 millis');
  const greenhouseCount = 53;
  answerDirectory(boards, greenhouseCount);
  const directory = inventedDirectory(greenhouseCount);
  const sources = { ...noSources(), directory };

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      // Triggering via command without any saved `titleWords` starts a run and ignores duplicates within 15m.
      yield* act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      const firstStart = yield* findBoardIndex(db, org);
      yield* act(indexDirectoryServer, { at: '2026-12-12T10:01:00.000Z' });
      const secondStart = yield* findBoardIndex(db, org);

      // Due outbox job runs batch 1 (40 boards) and schedules batch 2 with a 10s delay.
      yield* runDueJobs([indexDirectoryBoards]);
      const afterBatch1Reads = totalReads(boards);
      const afterBatch1 = yield* findBoardIndex(db, org);

      // Immediate due sweep respects the 10s delay; explicit batch 2 finishes the remaining 15 boards.
      yield* runDueJobs([indexDirectoryBoards]);
      const dueDuringDelayReads = totalReads(boards) - afterBatch1Reads;
      yield* runOnce(indexDirectoryBoards);
      const afterBatch2Reads = totalReads(boards) - afterBatch1Reads;
      const afterBatch2 = yield* findBoardIndex(db, org);

      // Running schedule immediately after completion performs zero extra reads.
      yield* runOnce(indexDirectoryOften.job);
      const afterIdleOftenReads = totalReads(boards);

      // Advancing past 24 hours allows a fresh sweep to run on the next schedule tick.
      if (afterBatch2) {
        yield* saveBoardIndex(db, {
          ...afterBatch2,
          cycleStartedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
        });
      }
      yield* runOnce(indexDirectoryOften.job);
      const afterDayReads = totalReads(boards) - afterIdleOftenReads;

      const searched = yield* queryBoardOpenings(
        db,
        org,
        { mode: 'openings', q: 'Infrastructure', softwareOnly: true },
        directory,
        Date.now(),
      );
      const { jobs } = yield* stored;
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
    }).pipe(Effect.provide(JobsTest(boards, undefined, sources))),
  );

  expect(outcome.firstStart).toMatchObject({ running: true, problem: '' });
  expect(outcome.firstStart?.totalBoards).toBeGreaterThan(0);
  // Second command inside the stale window is a no-op (updatedAt unchanged).
  expect(outcome.secondStart?.updatedAt.getTime()).toBe(outcome.firstStart?.updatedAt.getTime());
  expect(outcome.afterBatch1Reads).toBe(directoryIndexLimits.boardsPerRun);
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
  expect(outcome.afterDayReads).toBe(directoryIndexLimits.boardsPerRun);
  expect(outcome.searched.openings.map((o) => o.companyName)).toEqual(['Otter']);
  expect(outcome.jobs).toHaveLength(0);
}, 30_000);

test('indexDirectory records no-answer problem when every board in a batch fails', async () => {
  const boards = fakeBoards();
  boards.fail('https://jobs.ashbyhq.com/downco', 'no-answer');
  const directory = directoryBoardsOf(
    'DownCo\tdownco.example\tboard\tashby\tdownco\thttps://jobs.ashbyhq.com/downco',
    '',
  );

  const row = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      yield* runOnce(indexDirectoryBoards);
      return yield* findBoardIndex(yield* Database, org);
    }).pipe(Effect.provide(JobsTest(boards, undefined, { ...noSources(), directory }))),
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
  boards: ReturnType<typeof fakeBoards>,
  boardName: string,
  paused: { readonly resolve: () => void },
  release: { readonly promise: Promise<void> },
): typeof boards & { readonly layer: Layer.Layer<JobBoards> } {
  let hits = 0;
  return {
    ...boards,
    layer: Layer.unwrap(
      Effect.gen(function* () {
        const inner = yield* JobBoards;
        return Layer.succeed(JobBoards)({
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
  boards: ReturnType<typeof fakeBoards>,
  prefix: string,
  count: number,
) {
  const lines = Array.from({ length: count }, (_, i) => {
    const slug = `${prefix}${String(i).padStart(2, '0')}`;
    boards.answer(
      `https://job-boards.greenhouse.io/${slug}`,
      greenhouseJson(slug, [
        { id: `${i}`, title: 'Software Engineer', place: 'Remote', html: '<p>SWE</p>' },
      ]),
    );
    return `${slug}\t${slug}.example\tboard\tgreenhouse\t${slug}\thttps://job-boards.greenhouse.io/${slug}`;
  });
  return directoryBoardsOf(lines.join('\n'), '');
}

test('two overlapping indexDirectory workers cannot regress a finished ~done cycle back to batch 1 cursor', async () => {
  const boards = fakeBoards();
  const directory = setupGreenhouseDirectory(boards, 'co', 41);
  const workerAPaused = deferredSignal();
  const releaseWorkerA = deferredSignal();
  const raceBoards = pauseFirstBoardRead(boards, 'co39', workerAPaused, releaseWorkerA);

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      yield* act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      const workerAFiber = yield* Effect.forkChild(runOnce(indexDirectoryBoards, 'worker-a'));
      yield* Effect.promise(() => workerAPaused.promise);

      // Worker B completes both batches while Worker A is paused at the end of batch 1.
      yield* runOnce(indexDirectoryBoards, 'worker-b-1');
      yield* runOnce(indexDirectoryBoards, 'worker-b-2');
      const midRow = yield* findBoardIndex(db, org);

      releaseWorkerA.resolve();
      yield* Fiber.join(workerAFiber);

      const finalRow = yield* findBoardIndex(db, org);
      const readsBeforeIdle = totalReads(boards);
      yield* runOnce(indexDirectoryBoards, 'post-race-idle');
      const postRaceReads = totalReads(boards) - readsBeforeIdle;
      return { midRow, finalRow, postRaceReads };
    }).pipe(Effect.provide(JobsTest(raceBoards, undefined, { ...noSources(), directory }))),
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
  const quantinuum = bundledDirectoryBoards.find((entry) => entry.company === 'Quantinuum');
  expect(quantinuum).toMatchObject({
    key: 'lever:eu:quantinuum',
    board: { provider: 'lever', name: 'quantinuum', eu: true, postingId: '' },
  });
  if (!quantinuum) {
    throw new Error('Expected Quantinuum in bundledDirectoryBoards.');
  }
  const boards = fakeBoards();
  boards.answer(
    'https://jobs.eu.lever.co/quantinuum',
    leverJson('quantinuum', [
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
      const db = yield* Database;
      yield* act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      yield* runOnce(indexDirectoryBoards, 'lever-eu-run');
      return yield* queryBoardOpenings(
        db,
        org,
        { mode: 'openings', q: 'Quantum' },
        [quantinuum],
        Date.now(),
      );
    }).pipe(
      Effect.provide(JobsTest(boards, undefined, { ...noSources(), directory: [quantinuum] })),
    ),
  );

  expect(searched.openings.map((o) => [o.boardId, o.companyName, o.id])).toEqual([
    ['lever:eu:quantinuum', 'Quantinuum', 'q-1'],
  ]);
});

test('indexDirectory atomically refreshes BoardIndex counts and emits deltas mid-batch before commitBatchState', async () => {
  const boards = fakeBoards();
  const directory = setupGreenhouseDirectory(boards, 'mid', 4);
  const fourthPaused = deferredSignal();
  const releaseFourth = deferredSignal();
  const pausedBoards = pauseFirstBoardRead(boards, 'mid03', fourthPaused, releaseFourth);

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      const log = yield* EventLog;
      yield* act(indexDirectoryServer, { at: '2026-12-12T10:00:00.000Z' });
      const fiber = yield* Effect.forkChild(runOnce(indexDirectoryBoards, 'mid-batch-run'));
      yield* Effect.promise(() => fourthPaused.promise);
      // Wait for concurrent sibling boards mid0..mid2 to finish their in-memory SQLite transactions.
      for (let i = 0; i < 40; i += 1) {
        const current = yield* findBoardIndex(db, org);
        if ((current?.indexedBoards ?? 0) >= 3) {
          break;
        }
        yield* Effect.sleep('10 millis');
      }
      const midIndex = yield* findBoardIndex(db, org);
      const midSearch = yield* queryBoardOpenings(
        db,
        org,
        { mode: 'openings' },
        directory,
        Date.now(),
      );
      const pages = yield* Stream.runCollect(log.backlog(org, 0, new Set([`org:${org}`])));
      const midDeltas = pages.flatMap((p) => p.deltas).flatMap((d) => d.changes);
      releaseFourth.resolve();
      yield* Fiber.join(fiber);
      const finalIndex = yield* findBoardIndex(db, org);
      return { midIndex, midSearch, midDeltas, finalIndex };
    }).pipe(Effect.provide(JobsTest(pausedBoards, undefined, { ...noSources(), directory }))),
  );

  expect(outcome.midSearch.total).toBe(3);
  expect(outcome.midIndex).toMatchObject({
    running: true,
    indexedBoards: 3,
    totalOpenings: 3,
    sweOpenings: 3,
  });
  expect(
    outcome.midDeltas.some(
      (c) => c.model === 'BoardIndex' && c.action === 'upsert' && c.data?.totalOpenings === 3,
    ),
  ).toBe(true);
  expect(outcome.finalIndex).toMatchObject({
    running: false,
    indexedBoards: 4,
    totalOpenings: 4,
    sweOpenings: 4,
  });
});
