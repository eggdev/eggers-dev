import { expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import { ActorsTest, testActor } from '@repo/identity/testing/actor';
import { readBoardOpenings } from '@repo/jobs/contract/board-openings';
import { boardSummaryRecord } from '@repo/jobs/contract/board-summaries';
import { jobsClient } from '@repo/jobs/runtime/client';
import { JobBoardsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { createPool } from '@repo/sync/runtime/pool';
import { engine } from '@repo/sync/runtime/transport';
import { SyncRpcs } from '@repo/sync/types/protocol';
import { Effect, Layer, Schedule } from 'effect';
import { RpcClient } from 'effect/rpc';

import { socketClient, syncUrl, testServerWith } from '@/test/socket';

test('the owner can read a current board before any watch or pull, with an empty board distinct from an unreadable one', async () => {
  const boards = fakeBoards();
  const board = 'https://job-boards.greenhouse.io/fernwick';
  const link = `${board}/jobs/200`;
  const posting = {
    id: 200,
    title: 'Platform Engineer',
    location: { name: 'Remote' },
    absolute_url: link,
    departments: [{ name: 'Engineering' }],
    content: 'Full description',
  };
  boards.answer(board, {
    jobs: [
      {
        ...posting,
        first_published: '2026-11-20T10:00:00Z',
        pay_input_ranges: [{ min_cents: 18_000_000, max_cents: 22_000_000, currency_type: 'USD' }],
      },
      { ...posting, id: 201, absolute_url: '', updated_at: '2026-12-01T10:00:00Z' },
      { ...posting, id: 202, application_deadline: '2020-01-01' },
    ],
  });
  const actors = Layer.succeed(Actors)({
    fromHeaders: (headers) =>
      headers['x-test-owner'] === 'owner'
        ? Effect.succeed(testActor)
        : Effect.die(new Error('Owner required')),
  });
  await Effect.runPromise(
    Effect.gen(function* () {
      const origin = (yield* syncUrl).replace('ws:', 'http:');
      const get = (url: string, owner = true) => {
        const target = new URL(readBoardOpenings.path, origin);
        target.searchParams.set('url', url);
        return fetch(target, { headers: owner ? { 'x-test-owner': 'owner' } : {} });
      };
      yield* Effect.promise(async () => {
        const refused = await get(board, false);
        expect(refused.ok).toBe(false);
        const unsupported = await get('https://example.com/not-a-board');
        const detail = await get(link);
        expect(unsupported.status).toBe(400);
        expect(detail.status).toBe(400);
        expect(boards.reads.size).toBe(0);
        const response = await get(board);
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toContain('no-store');
        const body = await response.json();
        expect(body).toEqual({
          checkedAt: expect.any(String),
          openings: [
            {
              id: '200',
              title: 'Platform Engineer',
              place: 'Remote',
              url: link,
              department: 'Engineering',
              workplace: 'Remote',
              postedAt: '2026-11-20T10:00:00.000Z',
              pay: '180,000–220,000 USD',
            },
            {
              id: '201',
              title: 'Platform Engineer',
              place: 'Remote',
              url: `${board}/jobs/201`,
              department: 'Engineering',
              workplace: 'Remote',
              postedAt: '',
              pay: '',
            },
          ],
        });
        boards.answer(board, { jobs: [] });
        const empty = await get(board);
        expect(await empty.json()).toMatchObject({ openings: [] });
        boards.fail(board, 'no-answer');
        const failed = await get(board);
        expect(failed.status).toBe(502);
        expect(await failed.json()).toEqual({ reason: 'The job board did not answer.' });
      });
    }).pipe(Effect.provide(testServerWith(actors, JobBoardsTest(boards)))),
  );
});

test('on-demand board reads persist and sync a BoardSummary record to connected clients', async () => {
  const boards = fakeBoards();
  const board = 'https://job-boards.greenhouse.io/fernwick';
  boards.answer(board, {
    jobs: [
      {
        id: 200,
        title: 'Senior Software Engineer',
        location: { name: 'Remote' },
        absolute_url: `${board}/jobs/200`,
        departments: [{ name: 'Engineering' }],
        first_published: '2026-11-20T10:00:00Z',
        pay_input_ranges: [{ min_cents: 18_000_000, max_cents: 22_000_000, currency_type: 'USD' }],
        content: 'Build distributed systems',
      },
      {
        id: 201,
        title: 'Account Executive',
        location: { name: 'New York, NY' },
        absolute_url: `${board}/jobs/201`,
        departments: [{ name: 'Sales' }],
        first_published: '2026-11-21T10:00:00Z',
        content: 'Enterprise sales',
      },
    ],
  });
  const pool = createPool(jobsClient.localChanges, jobsClient.contract);
  const summary = await Effect.runPromise(
    Effect.gen(function* () {
      const ws = yield* syncUrl;
      const origin = ws.replace('ws:', 'http:');
      return yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(SyncRpcs);
        yield* Effect.forkScoped(engine(pool, client, 'digest', () => {}));
        const target = new URL(readBoardOpenings.path, origin);
        target.searchParams.set('url', board);
        yield* Effect.promise(async () => {
          const response = await fetch(target);
          expect(response.status).toBe(200);
        });
        yield* Effect.sync(() => pool.get(boardSummaryRecord, 'greenhouse:fernwick')).pipe(
          Effect.repeat({ until: Boolean, schedule: Schedule.spaced('20 millis') }),
          Effect.timeout('10 seconds'),
        );
        return pool.get(boardSummaryRecord, 'greenhouse:fernwick');
      }).pipe(Effect.scoped, Effect.provide(socketClient(ws)));
    }).pipe(Effect.provide(testServerWith(ActorsTest(), JobBoardsTest(boards)))),
  );
  expect(summary).toMatchObject({
    id: 'greenhouse:fernwick',
    boardUrl: board,
    totalOpenings: 2,
    sweOpenings: 1,
    newestPostedAt: '2026-11-21T10:00:00.000Z',
    newestSweAt: '2026-11-20T10:00:00.000Z',
    workplaces: ['Remote'],
    paySummary: '180,000–220,000 USD',
  });
}, 30_000);
