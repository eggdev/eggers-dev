import { expect, test } from 'bun:test';

import { claimJobs, finishJob, insertJob, nextJobAt } from '@repo/sync/repo/jobs';
import { Database } from '@repo/sync/service/database';
import { DatabaseTest } from '@repo/sync/testing/database';
import { Effect } from 'effect';

const run = <A, E>(program: Effect.Effect<A, E, Database>) =>
  Effect.runPromise(program.pipe(Effect.provide(DatabaseTest())));

const at = (minutes: number) => new Date(Date.UTC(2026, 10, 30, 12, minutes));

const job = (id: string, runAt: Date) => ({
  id,
  organizationId: null,
  name: 'test/job',
  payload: { id },
  runAt,
});

test('the next job falls due at the earliest run of a pending job or lock end of a running one', async () => {
  const result = await run(
    Effect.gen(function* () {
      const db = yield* Database;
      const empty = yield* nextJobAt(db);
      yield* insertJob(db, job('later', at(30)), at(0));
      yield* insertJob(db, job('soon', at(10)), at(0));
      const pending = yield* nextJobAt(db);
      // Claiming `soon` locks it until minute 20, so `later` and that lock remain.
      const claimed = yield* claimJobs(db, at(10), at(20), 1);
      const running = yield* nextJobAt(db);
      yield* finishJob(db, 'soon', at(15));
      const finished = yield* nextJobAt(db);
      return { empty, pending, claimed: claimed.map((row) => row.id), running, finished };
    }),
  );
  expect(result).toEqual({
    empty: undefined,
    pending: at(10),
    claimed: ['soon'],
    running: at(20),
    finished: at(30),
  });
});

test('a claim takes the due jobs, oldest first, up to its limit, and a job whose lock ended again', async () => {
  const result = await run(
    Effect.gen(function* () {
      const db = yield* Database;
      for (const [index, minutes] of [5, 1, 3, 50].entries()) {
        yield* insertJob(db, job(`j${index}`, at(minutes)), at(0));
      }
      const first = yield* claimJobs(db, at(10), at(12), 2);
      const second = yield* claimJobs(db, at(10), at(12), 5);
      // Past minute 12 the locks of the first two ended, so they are due again.
      const third = yield* claimJobs(db, at(13), at(20), 5);
      return [first, second, third].map((rows) => rows.map((row) => row.id));
    }),
  );
  expect(result).toEqual([['j1', 'j2'], ['j0'], ['j1', 'j2', 'j0']]);
});
