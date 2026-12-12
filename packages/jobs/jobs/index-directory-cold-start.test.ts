import { expect, test } from 'bun:test';

import { indexDirectoryBoards } from '@repo/jobs/jobs/index-directory';
import { findBoardIndex } from '@repo/jobs/repo/board-openings';
import { queryBoardOpenings } from '@repo/jobs/repo/board-openings-search';
import { directoryBoardsOf } from '@repo/jobs/service/directory-boards';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { org, runOnce } from '@repo/jobs/testing/discovery';
import { greenhouseJson } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards, noSources } from '@repo/jobs/testing/jobs';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import { ConfigProvider, Effect, Fiber, Layer, Stream } from 'effect';

function deferredSignal() {
  let resolve!: () => void;
  const promise = new Promise<void>((_resolve) => {
    resolve = _resolve;
  });
  return { promise, resolve };
}

test('cold-start production-scheduled indexDirectory seeds BoardIndex before batch reads so paused runs publish counts mid-batch', async () => {
  const boards = fakeBoards();
  const directory = directoryBoardsOf(
    [
      'Cold 00\tcold00.example\tboard\tgreenhouse\tcold00\thttps://job-boards.greenhouse.io/cold00',
      'Cold 01\tcold01.example\tboard\tgreenhouse\tcold01\thttps://job-boards.greenhouse.io/cold01',
    ].join('\n'),
    '',
  );
  for (const slug of ['cold00', 'cold01']) {
    boards.answer(
      `https://job-boards.greenhouse.io/${slug}`,
      greenhouseJson(slug, [
        { id: `${slug}-1`, title: 'Software Engineer', place: 'Remote', html: '<p>SWE</p>' },
      ]),
    );
  }

  const secondPaused = deferredSignal();
  const releaseSecond = deferredSignal();
  const pausedBoards: typeof boards & { readonly layer: Layer.Layer<JobBoards> } = {
    ...boards,
    layer: Layer.unwrap(
      Effect.gen(function* () {
        const inner = yield* JobBoards;
        return Layer.succeed(JobBoards)({
          readBoard: (board, keep) =>
            board.name === 'cold01'
              ? Effect.sync(() => secondPaused.resolve()).pipe(
                  Effect.andThen(Effect.promise(() => releaseSecond.promise)),
                  Effect.andThen(inner.readBoard(board, keep)),
                )
              : inner.readBoard(board, keep),
          readPosting: inner.readPosting,
        });
      }).pipe(Effect.provide(boards.layer)),
    ),
  };

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      const log = yield* EventLog;
      const fiber = yield* Effect.forkChild(runOnce(indexDirectoryBoards, 'cold-start-run'));
      yield* Effect.promise(() => secondPaused.promise);

      for (let i = 0; i < 40; i += 1) {
        const probe = yield* queryBoardOpenings(
          db,
          org,
          { mode: 'openings' },
          directory,
          Date.now(),
        );
        if (probe.total >= 1) {
          break;
        }
        yield* Effect.sleep('10 millis');
      }

      const midSearch = yield* queryBoardOpenings(
        db,
        org,
        { mode: 'openings' },
        directory,
        Date.now(),
      );
      const midIndex = yield* findBoardIndex(db, org);
      const pages = yield* Stream.runCollect(log.backlog(org, 0, new Set([`org:${org}`])));
      const midChanges = pages.flatMap((p) => p.deltas).flatMap((d) => d.changes);

      releaseSecond.resolve();
      yield* Fiber.join(fiber);

      const finalIndex = yield* findBoardIndex(db, org);
      const readsBeforeIdle = [...boards.reads.values()].reduce((sum, count) => sum + count, 0);
      yield* runOnce(indexDirectoryBoards, 'cold-idle-run');
      const readsAfterIdle = [...boards.reads.values()].reduce((sum, count) => sum + count, 0);
      return {
        midSearch,
        midIndex,
        midChanges,
        finalIndex,
        idleReads: readsAfterIdle - readsBeforeIdle,
      };
    }).pipe(
      Effect.provide(JobsTest(pausedBoards, undefined, { ...noSources(), directory })),
      Effect.provide(
        ConfigProvider.layer(ConfigProvider.fromEnv({ env: { NODE_ENV: 'production' } })),
      ),
    ),
  );

  expect(outcome.midSearch).toMatchObject({
    total: 1,
    indexedBoards: 1,
    indexedOpenings: 1,
    indexedSweOpenings: 1,
  });
  expect(outcome.midIndex).toMatchObject({
    running: true,
    indexedBoards: 1,
    totalBoards: 2,
    totalOpenings: 1,
    sweOpenings: 1,
  });
  expect(
    outcome.midChanges.some(
      (c) => c.model === 'BoardSummary' && c.action === 'upsert' && c.id === 'greenhouse:cold00',
    ),
  ).toBe(true);
  expect(
    outcome.midChanges.some(
      (c) =>
        c.model === 'BoardIndex' &&
        c.action === 'upsert' &&
        c.data?.indexedBoards === 1 &&
        c.data?.totalOpenings === 1 &&
        c.data?.sweOpenings === 1,
    ),
  ).toBe(true);
  expect(outcome.finalIndex).toMatchObject({
    running: false,
    cursor: '~done',
    indexedBoards: 2,
    totalBoards: 2,
    totalOpenings: 2,
    sweOpenings: 2,
  });
  expect(outcome.finalIndex?.cycleFinishedAt).not.toBeNull();
  expect(outcome.idleReads).toBe(0);
});
