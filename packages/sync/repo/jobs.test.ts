import { expect, test } from 'bun:test';

import * as Jobs from '@repo/sync/repo/jobs';
import * as Database2 from '@repo/sync/service/database';
import * as Database3 from '@repo/sync/testing/database';
import { Effect } from 'effect';

const run = <A, E>(program: Effect.Effect<A, E, Database2.Database>) =>
  Effect.runPromise(program.pipe(Effect.provide(Database3.DatabaseTest())));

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
      const db = yield* Database2.Database;
      const empty = yield* Jobs.nextJobAt(db);
      yield* Jobs.insertJob(db, job('later', at(30)), at(0));
      yield* Jobs.insertJob(db, job('soon', at(10)), at(0));
      const pending = yield* Jobs.nextJobAt(db);
      // Claiming `soon` locks it until minute 20, so `later` and that lock remain.
      const claimed = yield* Jobs.claimJobs(db, at(10), at(20), 1);
      const running = yield* Jobs.nextJobAt(db);
      yield* Jobs.finishJob(db, 'soon', at(15));
      const finished = yield* Jobs.nextJobAt(db);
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
      const db = yield* Database2.Database;
      for (const [index, minutes] of [5, 1, 3, 50].entries()) {
        yield* Jobs.insertJob(db, job(`j${index}`, at(minutes)), at(0));
      }
      const first = yield* Jobs.claimJobs(db, at(10), at(12), 2);
      const second = yield* Jobs.claimJobs(db, at(10), at(12), 5);
      // Past minute 12 the locks of the first two ended, so they are due again.
      const third = yield* Jobs.claimJobs(db, at(13), at(20), 5);
      return [first, second, third].map((rows) => rows.map((row) => row.id));
    }),
  );
  expect(result).toEqual([['j1', 'j2'], ['j0'], ['j1', 'j2', 'j0']]);
});
