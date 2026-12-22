import { expect, test } from 'bun:test';

import * as IndexDirectory from '@repo/jobs/jobs/index-directory';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as BoardOpeningsSearch from '@repo/jobs/repo/board-openings-search';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import * as JobBoardsModule from '@repo/jobs/service/job-boards';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as DatabaseModule from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import { ConfigProvider, Effect, Fiber, Layer, Stream } from 'effect';

function deferredSignal() {
  let resolve!: () => void;
  const promise = new Promise<void>((_resolve) => {
    resolve = _resolve;
  });
  return { promise, resolve };
}

test('a cold-start directory sweep publishes its summaries, openings and pulse together', async () => {
  const boards = Jobs.fakeBoards();
  const directory = DirectoryBoards.directoryBoardsOf(
    [
      'Cold 00\tcold00.example\tboard\tgreenhouse\tcold00\thttps://job-boards.greenhouse.io/cold00',
      'Cold 01\tcold01.example\tboard\tgreenhouse\tcold01\thttps://job-boards.greenhouse.io/cold01',
    ].join('\n'),
    '',
  );
  for (const slug of ['cold00', 'cold01']) {
    boards.answer(
      `https://job-boards.greenhouse.io/${slug}`,
      Fixtures.greenhouseJson(slug, [
        { id: `${slug}-1`, title: 'Software Engineer', place: 'Remote', html: '<p>SWE</p>' },
      ]),
    );
  }

  const secondPaused = deferredSignal();
  const releaseSecond = deferredSignal();
  const pausedBoards: typeof boards & { readonly layer: Layer.Layer<JobBoardsModule.JobBoards> } = {
    ...boards,
    layer: Layer.unwrap(
      Effect.gen(function* () {
        const inner = yield* JobBoardsModule.JobBoards;
        return Layer.succeed(JobBoardsModule.JobBoards)({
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
      const db = yield* DatabaseModule.Database;
      const log = yield* EventLogModule.EventLog;
      const fiber = yield* Effect.forkChild(
        Discovery.runOnce(IndexDirectory.indexDirectoryBoards, 'cold-start-run'),
      );
      yield* Effect.promise(() => secondPaused.promise);

      const midSearch = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        Discovery.org,
        { mode: 'openings' },
        directory,
        Date.now(),
      );
      const midIndex = yield* BoardOpenings.findBoardIndex(db, Discovery.org);
      const pages = yield* Stream.runCollect(
        log.backlog(Discovery.org, 0, new Set([`org:${Discovery.org}`])),
      );
      const midChanges = pages.flatMap((p) => p.deltas).flatMap((d) => d.changes);

      releaseSecond.resolve();
      yield* Fiber.join(fiber);

      const finalPages = yield* Stream.runCollect(
        log.backlog(
          Discovery.org,
          0,
          new Set([`org:${Discovery.org}`, `jobs-server:${Discovery.org}`]),
        ),
      );
      const finalDeltas = finalPages.flatMap((page) => page.deltas);
      const finalIndex = yield* BoardOpenings.findBoardIndex(db, Discovery.org);
      const readsBeforeIdle = [...boards.reads.values()].reduce((sum, count) => sum + count, 0);
      yield* Discovery.runOnce(IndexDirectory.indexDirectoryBoards, 'cold-idle-run');
      const readsAfterIdle = [...boards.reads.values()].reduce((sum, count) => sum + count, 0);
      return {
        midSearch,
        midIndex,
        midChanges,
        finalDeltas,
        finalIndex,
        idleReads: readsAfterIdle - readsBeforeIdle,
      };
    }).pipe(
      Effect.provide(Jobs.JobsTest(pausedBoards, undefined, { ...Jobs.noSources(), directory })),
      Effect.provide(
        ConfigProvider.layer(ConfigProvider.fromEnv({ env: { NODE_ENV: 'production' } })),
      ),
    ),
  );

  expect(outcome.midSearch).toMatchObject({ total: 0, indexedBoards: 0, indexedOpenings: 0 });
  expect(outcome.midIndex).toBeUndefined();
  expect(outcome.midChanges).toEqual([]);
  expect(outcome.finalDeltas).toHaveLength(1);
  const changes = outcome.finalDeltas[0]?.changes ?? [];
  expect(changes.filter((change) => change.model === 'BoardSummary')).toHaveLength(2);
  expect(changes.filter((change) => change.model === 'StudioPulse')).toEqual([
    expect.objectContaining({ data: expect.objectContaining({ boardsRev: 1 }) }),
  ]);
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
