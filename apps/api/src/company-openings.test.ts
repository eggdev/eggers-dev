import { expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import { testActor } from '@repo/identity/testing/actor';
import { readBoardOpenings } from '@repo/jobs/contract/board-openings';
import { JobBoardsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { Effect, Layer } from 'effect';

import { syncUrl, testServerWith } from '@/test/socket';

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
      { ...posting, first_published: '2026-11-20T10:00:00Z' },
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
            },
            {
              id: '201',
              title: 'Platform Engineer',
              place: 'Remote',
              url: `${board}/jobs/201`,
              department: 'Engineering',
              workplace: 'Remote',
              postedAt: '',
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
