import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as QueryRoutes from '@repo/jobs/contract/query-routes';
import * as Sources from '@repo/jobs/contract/sources';
import { jobsClient } from '@repo/jobs/runtime/client';
import * as Catalog from '@repo/jobs/service/catalog';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import * as Pool from '@repo/sync/runtime/pool';
import * as Transport from '@repo/sync/runtime/transport';
import * as Protocol from '@repo/sync/types/protocol';
import { Effect, Schedule } from 'effect';
import { RpcClient } from 'effect/rpc';

import * as Socket from '@/test/socket';

const at = '2026-12-01T12:00:00.000Z';

function sessionStays() {
  // The session does not end in this test.
}

const until = (ready: () => boolean) =>
  Effect.sync(ready).pipe(
    Effect.repeat({ until: (done) => done, schedule: Schedule.spaced('20 millis') }),
    Effect.timeout('10 seconds'),
  );

type JobItem = {
  id: string;
  source: string;
  foundBy: string;
  company: string;
  companyId: string;
  title: string;
  url: string;
  postingKey: string;
  stage: string;
};

test('a job the catalog finds is served via query routes with its source, and watching its company links it', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer(
    'https://jobs.ashbyhq.com/Quillfeather',
    Fixtures.ashbyJson('Quillfeather', [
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
  const catalog = Catalog.catalogOf('ashby\tQuillfeather\tQuillfeather');
  const pool = Pool.createPool(jobsClient.localChanges, jobsClient.contract);
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const ws = yield* Socket.syncUrl;
      const origin = ws.replace('ws:', 'http:');
      const readJobs = () =>
        Effect.promise(async () => {
          const body = (await fetch(new URL(QueryRoutes.queryJobs.path, origin)).then((r) =>
            r.json(),
          )) as {
            jobs: JobItem[];
          };
          return body.jobs;
        });
      return yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(Protocol.SyncRpcs);
        yield* Effect.forkScoped(Transport.engine(pool, client, 'digest', sessionStays));
        pool.run(Jobs.editPreferences, { titleWords: ['frontend engineer'], at });
        pool.run(Sources.setSource, { id: 'catalog', enabled: false, at });
        pool.run(Sources.setSource, {
          id: 'catalog',
          enabled: true,
          at: '2026-12-01T12:00:01.000Z',
        });
        yield* until(() => Boolean(pool.get(Sources.sourceRecord, 'catalog')?.lastReadAt));
        const beforeWatch = yield* readJobs();
        const found = beforeWatch[0];
        const source = pool.get(Sources.sourceRecord, 'catalog');
        const board = found
          ? Sources.boardOfJob({ ...found, postingKey: found.postingKey ?? '' })
          : undefined;
        pool.run(Jobs.addCompany, {
          id: 'company-quillfeather',
          name: found?.company ?? '',
          boardUrl: board ? Boards.boardUrlOf(board) : '',
          at,
        });
        yield* Effect.gen(function* () {
          const jobs = yield* readJobs();
          return jobs[0]?.foundBy === '';
        }).pipe(
          Effect.repeat({ until: (done) => done, schedule: Schedule.spaced('25 millis') }),
          Effect.timeout('10 seconds'),
        );
        const afterWatch = yield* readJobs();
        return {
          found,
          source,
          watched: afterWatch[0],
          ids: afterWatch.map((job) => job.id),
          syncedJobIds: pool.ids(Jobs.jobRecord),
        };
      }).pipe(Effect.scoped, Effect.provide(Socket.socketClient(ws)));
    }).pipe(
      Effect.provide(
        Socket.testServerWith(
          Actor.ActorsTest(),
          Jobs2.JobBoardsTest(boards, { ...Jobs2.noSources(), catalog }),
        ),
      ),
    ),
  );
  expect(outcome.syncedJobIds).toEqual([]);
  expect(outcome.found).toMatchObject({
    id: 'catalog:ashby:quillfeather:5f1c',
    source: 'pull',
    foundBy: 'catalog',
    company: 'Quillfeather',
    title: 'Senior Frontend Engineer',
    stage: 'Found',
  });
  expect(outcome.source).toMatchObject({ enabled: true, progress: 1, total: 1, problem: '' });
  expect(outcome.ids).toEqual([outcome.found?.id ?? '']);
  expect(outcome.watched?.companyId).not.toBe('');
});
