import { afterAll, expect, test } from 'bun:test';

import { job } from '@repo/sync/contract/job';
import { Database } from '@repo/sync/service/database';
import { Outbox, OutboxLive, defineJob, hasNewerOutboxJob } from '@repo/sync/service/jobs';
import type { JobContext } from '@repo/sync/service/jobs';
import { DatabaseTest } from '@repo/sync/testing/database';
import { removeTypeFixtures, typeErrors } from '@repo/sync/testing/type-errors';
import { JobPayloadMismatch } from '@repo/sync/types/job-payload-mismatch';
import { Clock, Effect, Layer } from 'effect';

const context: JobContext = {
  jobId: 'job-1',
  organizationId: null,
  attempt: 1,
  commit: () => Effect.succeed(0),
};

const countDeclaration = job('drafts/count', { payload: { spaceId: 'string' } });
const count = defineJob(countDeclaration, () => Effect.void);

test('a job runs on a payload that matches its declaration, and fails on one that does not', async () => {
  const ran = await Effect.runPromise(count.execute({ spaceId: 'general' }, context));
  expect(ran).toBeUndefined();
  const failure = await Effect.runPromise(Effect.flip(count.execute({ spaceId: 1 }, context)));
  expect(failure).toBeInstanceOf(JobPayloadMismatch);
  expect(failure).toMatchObject({ _tag: 'JobPayloadMismatch', job: 'drafts/count' });
});

test('a job encodes its payload as the payload itself, since it is plain JSON', () => {
  expect(count.encode({ spaceId: 'general' })).toEqual({ spaceId: 'general' });
  expect(count.name).toBe('drafts/count');
});

const isSpace = (spaceId: string) => (payload: unknown) =>
  typeof payload === 'object' &&
  payload !== null &&
  'spaceId' in payload &&
  payload.spaceId === spaceId;

test('hasNewerOutboxJob compares SQLite rowid across same-millisecond, org, name, and predicate filters', async () => {
  const sameMs = Date.UTC(2026, 11, 13, 1, 0, 0);
  const fixedClock: Clock.Clock = {
    currentTimeMillisUnsafe: () => sameMs,
    currentTimeMillis: Effect.sync(() => sameMs),
    currentTimeNanosUnsafe: () => BigInt(sameMs) * 1_000_000n,
    currentTimeNanos: Effect.sync(() => BigInt(sameMs) * 1_000_000n),
    monotonicTimeNanosUnsafe: () => BigInt(sameMs) * 1_000_000n,
    monotonicTimeNanos: Effect.sync(() => BigInt(sameMs) * 1_000_000n),
    sleep: () => Effect.void,
  };
  const layer = Layer.merge(OutboxLive, DatabaseTest());

  const res = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      const outbox = yield* Outbox;
      yield* outbox.enqueue(db, count, { spaceId: 's1' }, { id: 'j-1', organizationId: 'org-a' });
      yield* outbox.enqueue(db, count, { spaceId: 's2' }, { id: 'j-2', organizationId: 'org-a' });
      yield* outbox.enqueue(db, count, { spaceId: 's1' }, { id: 'j-3', organizationId: 'org-b' });
      yield* outbox.enqueue(db, count, { spaceId: 's1' }, { id: 'j-4', organizationId: 'org-a' });
      return {
        missing: yield* hasNewerOutboxJob('org-a', count.name, 'nope', isSpace('s1')),
        first: yield* hasNewerOutboxJob('org-a', count.name, 'j-1', isSpace('s1')),
        secondOther: yield* hasNewerOutboxJob('org-a', count.name, 'j-2', isSpace('s2')),
        fourthLast: yield* hasNewerOutboxJob('org-a', count.name, 'j-4', isSpace('s1')),
      };
    }).pipe(Effect.provide(layer), Effect.provideService(Clock.Clock, fixedClock)),
  );
  expect(res).toEqual({
    missing: false,
    first: true,
    secondOther: false,
    fourthLast: false,
  });
});

afterAll(removeTypeFixtures);

test('a job with a wrong payload does not compile', async () => {
  const errors = await typeErrors(`import { job } from '@repo/sync/contract/job';
import { Outbox, defineJob } from '@repo/sync/service/jobs';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

const countDeclaration = job('drafts/count', { payload: { spaceId: 'string' } });
const count = defineJob(countDeclaration, () => Effect.void);
export const wrongPayload = (db: DrizzleDatabase) =>
  Effect.gen(function* () {
    const outbox = yield* Outbox;
    yield* outbox.enqueue(db, count, { spaceId: 1 }, { id: 'j1', organizationId: null });
  });
`);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("Type 'number' is not assignable to type 'string'");
}, 30_000);
