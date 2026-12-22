import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as QueryRoutes from '@repo/jobs/contract/query-routes';
import * as StudioPulse from '@repo/jobs/contract/studio-pulse';
import { jobsClient } from '@repo/jobs/runtime/client';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import * as Pool from '@repo/sync/runtime/pool';
import * as Transport from '@repo/sync/runtime/transport';
import * as Protocol from '@repo/sync/types/protocol';
import { Effect, Schedule } from 'effect';
import { RpcClient } from 'effect/rpc';

import * as Socket from '@/test/socket';

const board = 'https://boards.greenhouse.io/fernwick';
const at = '2026-11-21T12:00:00.000Z';

function sessionStays() {
  // The session does not end in this test.
}

const until = (ready: () => boolean) =>
  Effect.sync(ready).pipe(
    Effect.repeat({ until: (done) => done, schedule: Schedule.spaced('20 millis') }),
    Effect.timeout('10 seconds'),
  );

test('a watched company that a client adds is read on the server, heavy records stay off org sync, and a second pull keeps the closed job closed', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer(
    board,
    Fixtures.greenhouseJson('fernwick', [
      { id: '201', title: 'Platform Engineer', place: 'Oslo', html: '<p>Run it.</p>' },
      { id: '202', title: 'Data Engineer', place: 'Remote', html: '<p>Clean it.</p>' },
    ]),
  );
  const pool = Pool.createPool(jobsClient.localChanges, jobsClient.contract);
  const first = 'pull:greenhouse:fernwick:201';
  const companyId = 'company-fernwick';
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const ws = yield* Socket.syncUrl;
      const origin = ws.replace('ws:', 'http:');
      return yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(Protocol.SyncRpcs);
        yield* Effect.forkScoped(Transport.engine(pool, client, 'digest', sessionStays));
        pool.run(Jobs.addCompany, { id: companyId, name: 'Fernwick', boardUrl: board, at });
        yield* until(
          () => (pool.get(Jobs.watchedCompanyRecord, companyId)?.lastPostingCount ?? 0) === 2,
        );
        const read = pool.get(Jobs.watchedCompanyRecord, companyId);
        pool.run(Jobs.setStage, { id: first, stage: 'Closed', at });
        const pulseBefore =
          pool.get(StudioPulse.studioPulseRecord, StudioPulse.studioPulseId)?.jobsRev ?? 0;
        pool.run(BoardOpenings.pullNow, { at });
        yield* until(
          () => pool.get(BoardOpenings.pullRecord, BoardOpenings.pullId)?.running === true,
        );
        yield* until(
          () => pool.get(BoardOpenings.pullRecord, BoardOpenings.pullId)?.running === false,
        );
        yield* until(
          () =>
            (pool.get(StudioPulse.studioPulseRecord, StudioPulse.studioPulseId)?.jobsRev ?? 0) >=
            pulseBefore,
        );
        const jobsPage = yield* Effect.promise(() =>
          fetch(new URL(QueryRoutes.queryJobs.path, origin)).then((r) => r.json()),
        );
        const companiesPage = yield* Effect.promise(() =>
          fetch(new URL(`${QueryRoutes.queryCompanies.path}?q=fernwick`, origin)).then((r) =>
            r.json(),
          ),
        );
        return {
          read,
          jobsPage: jobsPage as { jobs: { id: string; stage: string }[] },
          companiesPage: companiesPage as {
            companies: {
              summary: { id: string; totalOpenings: number; sweOpenings: number } | null;
            }[];
          },
          syncedJobIds: pool.ids(Jobs.jobRecord),
          syncedSummaryIds: pool.ids(BoardSummaries.boardSummaryRecord),
        };
      }).pipe(Effect.scoped, Effect.provide(Socket.socketClient(ws)));
    }).pipe(Effect.provide(Socket.testServerWith(Actor.ActorsTest(), Jobs2.JobBoardsTest(boards)))),
  );
  expect(outcome.read).toMatchObject({ lastPostingCount: 2, lastKeptCount: 2, lastProblem: '' });
  expect(outcome.syncedJobIds).toEqual([]);
  expect(outcome.syncedSummaryIds).toEqual([]);
  expect(outcome.companiesPage.companies[0]?.summary).toMatchObject({
    id: 'greenhouse:fernwick',
    totalOpenings: 2,
    sweOpenings: 2,
  });
  expect(outcome.jobsPage.jobs.map((item) => item.id).toSorted()).toEqual([
    first,
    'pull:greenhouse:fernwick:202',
  ]);
  expect(outcome.jobsPage.jobs.find((item) => item.id === first)?.stage).toBe('Closed');
  expect(boards.reads.get('greenhouse:fernwick')).toBe(2);
}, 30_000);
