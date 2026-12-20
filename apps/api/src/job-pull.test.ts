import { expect, test } from 'bun:test';

import { ActorsTest } from '@repo/identity/testing/actor';
import { pullId, pullNow, pullRecord } from '@repo/jobs/contract/board-openings';
import { boardSummaryRecord } from '@repo/jobs/contract/board-summaries';
import { addCompany, jobRecord, setStage, watchedCompanyRecord } from '@repo/jobs/contract/jobs';
import { jobsClient } from '@repo/jobs/runtime/client';
import { greenhouseJson } from '@repo/jobs/testing/fixtures';
import { JobBoardsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { createPool } from '@repo/sync/runtime/pool';
import { engine } from '@repo/sync/runtime/transport';
import { SyncRpcs } from '@repo/sync/types/protocol';
import { Effect, Schedule } from 'effect';
import { RpcClient } from 'effect/rpc';

import { socketClient, syncUrl, testServerWith } from '@/test/socket';

const board = 'https://boards.greenhouse.io/fernwick';
const at = '2026-11-21T12:00:00.000Z';

function sessionStays() {
  // The session does not end in this test.
}

/** Waits until the pool holds what `ready` asks for, checking every 20 ms. */
const until = (ready: () => boolean) =>
  Effect.sync(ready).pipe(
    Effect.repeat({ until: (done) => done, schedule: Schedule.spaced('20 millis') }),
    Effect.timeout('10 seconds'),
  );

test('a watched company that a client adds is read on the server, and its jobs reach the client; a second pull keeps the closed job closed and adds no copy', async () => {
  const boards = fakeBoards();
  boards.answer(
    board,
    greenhouseJson('fernwick', [
      { id: '201', title: 'Platform Engineer', place: 'Oslo', html: '<p>Run it.</p>' },
      { id: '202', title: 'Data Engineer', place: 'Remote', html: '<p>Clean it.</p>' },
    ]),
  );
  const pool = createPool(jobsClient.localChanges, jobsClient.contract);
  const first = 'pull:greenhouse:fernwick:201';
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const url = yield* syncUrl;
      return yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(SyncRpcs);
        yield* Effect.forkScoped(engine(pool, client, 'digest', sessionStays));
        const companyId =
          pool.runStamped(addCompany, { name: 'Fernwick', boardUrl: board, at }).input?.id ?? '';
        yield* until(() => pool.ids(jobRecord).length === 2);
        const read = pool.get(watchedCompanyRecord, companyId);
        pool.run(setStage, { id: first, stage: 'Closed', at });
        pool.run(pullNow, { at });
        yield* until(() => pool.get(pullRecord, pullId)?.running === true);
        yield* until(() => pool.get(pullRecord, pullId)?.running === false);
        return {
          read,
          summary: pool.get(boardSummaryRecord, 'greenhouse:fernwick'),
          ids: pool.ids(jobRecord),
          stage: pool.get(jobRecord, first)?.stage,
        };
      }).pipe(Effect.scoped, Effect.provide(socketClient(url)));
    }).pipe(Effect.provide(testServerWith(ActorsTest(), JobBoardsTest(boards)))),
  );
  expect(outcome.read).toMatchObject({ lastPostingCount: 2, lastKeptCount: 2, lastProblem: '' });
  expect(outcome.summary).toMatchObject({
    id: 'greenhouse:fernwick',
    totalOpenings: 2,
    sweOpenings: 2,
  });
  expect([...outcome.ids].toSorted()).toEqual([first, 'pull:greenhouse:fernwick:202']);
  expect(outcome.stage).toBe('Closed');
  expect(boards.reads.get('greenhouse:fernwick')).toBe(2);
}, 30_000);
