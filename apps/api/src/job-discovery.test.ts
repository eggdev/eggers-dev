import { expect, test } from 'bun:test';

import { ActorsTest } from '@repo/identity/testing/actor';
import { boardUrlOf } from '@repo/jobs/contract/boards';
import { addCompany, editPreferences, jobRecord } from '@repo/jobs/contract/jobs';
import { boardOfJob, setSource, sourceRecord } from '@repo/jobs/contract/sources';
import { jobsClient } from '@repo/jobs/runtime/client';
import { catalogOf } from '@repo/jobs/service/catalog';
import { ashbyJson } from '@repo/jobs/testing/fixtures';
import { JobBoardsTest, fakeBoards, noSources } from '@repo/jobs/testing/jobs';
import { createPool } from '@repo/sync/runtime/pool';
import { engine } from '@repo/sync/runtime/transport';
import { SyncRpcs } from '@repo/sync/types/protocol';
import { Effect, Schedule } from 'effect';
import { RpcClient } from 'effect/rpc';

import { socketClient, syncUrl, testServerWith } from '@/test/socket';

const at = '2026-12-01T12:00:00.000Z';

function sessionStays() {
  // The session does not end in this test.
}

/** Waits until the pool holds what `ready` asks for, checking every 20 ms. */
const until = (ready: () => boolean) =>
  Effect.sync(ready).pipe(
    Effect.repeat({ until: (done) => done, schedule: Schedule.spaced('20 millis') }),
    Effect.timeout('10 seconds'),
  );

test('a job the catalog finds reaches the client with its source, and watching its company from the job makes it the hourly pull’s', async () => {
  const boards = fakeBoards();
  boards.answer(
    'https://jobs.ashbyhq.com/Quillfeather',
    ashbyJson('Quillfeather', [
      {
        id: '5f1c',
        title: 'Senior Frontend Engineer',
        place: 'Remote',
        html: '<p>Own the UI.</p>',
        remote: true,
      },
      { id: '5f1d', title: 'Account Executive', place: 'Remote', html: '<p>Sell.</p>' },
    ]),
  );
  const catalog = catalogOf('ashby\tQuillfeather\tQuillfeather');
  const pool = createPool(jobsClient.localChanges, jobsClient.contract);
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const url = yield* syncUrl;
      return yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(SyncRpcs);
        yield* Effect.forkScoped(engine(pool, client, 'digest', sessionStays));
        pool.run(editPreferences, { titleWords: ['frontend engineer'], at });
        // Turning the catalog off and on reads its next boards at once.
        pool.run(setSource, { id: 'catalog', enabled: false, at });
        pool.run(setSource, { id: 'catalog', enabled: true, at: '2026-12-01T12:00:01.000Z' });
        // The catalog commits each board's jobs before it publishes the completed read.
        yield* until(
          () =>
            pool.ids(jobRecord).length === 1 &&
            Boolean(pool.get(sourceRecord, 'catalog')?.lastReadAt),
        );
        const found = pool.get(jobRecord, pool.ids(jobRecord)[0] ?? '');
        const source = pool.get(sourceRecord, 'catalog');
        // "Watch Quillfeather" on the job, as the job screen runs it.
        const board = found ? boardOfJob(found) : undefined;
        pool.runStamped(addCompany, {
          name: found?.company ?? '',
          boardUrl: board ? boardUrlOf(board) : '',
          at,
        });
        yield* until(() => pool.get(jobRecord, found?.id ?? '')?.foundBy === '');
        return {
          found,
          source,
          watched: pool.get(jobRecord, found?.id ?? ''),
          ids: pool.ids(jobRecord),
        };
      }).pipe(Effect.scoped, Effect.provide(socketClient(url)));
    }).pipe(
      Effect.provide(
        testServerWith(ActorsTest(), JobBoardsTest(boards, { ...noSources(), catalog })),
      ),
    ),
  );
  expect(outcome.found).toMatchObject({
    source: 'pull',
    foundBy: 'catalog',
    company: 'Quillfeather',
    title: 'Senior Frontend Engineer',
    postingKey: 'ashby:quillfeather:5f1c',
    stage: 'Found',
  });
  expect(outcome.source).toMatchObject({ enabled: true, progress: 1, total: 1, problem: '' });
  expect(outcome.ids).toEqual([outcome.found?.id ?? '']);
  expect(outcome.watched?.companyId).not.toBe('');
});
