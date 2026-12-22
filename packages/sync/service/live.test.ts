import { expect, test } from 'bun:test';

import * as Define from '@repo/sync/contract/define';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Record2 from '@repo/sync/contract/record';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import * as EventLog2 from '@repo/sync/service/event-log';
import { feed } from '@repo/sync/service/feed';
import type { LoadRequest } from '@repo/sync/service/feed';
import * as Database from '@repo/sync/testing/database';
import type { Change, SyncMessage } from '@repo/sync/types/protocol';
import { Context, Effect, Fiber, Layer, Logger, Queue, References, Stream } from 'effect';

const cardRecord = Record2.record('Card', {
  fields: { id: 'string', title: 'string' },
  groups: [EngineGroups.organizationGroup.ofScope],
});
const cards = Define.defineContract('cards', { records: [cardRecord], commands: [], loads: [] });

const upsert = (id: string): Change => ({
  model: 'Card',
  id,
  action: 'upsert',
  data: { id, title: id },
  groups: ['org:a'],
});

/** The server: one process, an event log over the database of the test. */
const serverProcess = () => Layer.fresh(EventLog2.eventLog([cards]).pipe(Layer.provide(WakeLocal)));

/** A warning that the program logged, with its annotations. */
type Warning = {
  readonly message: unknown;
  readonly annotations: globalThis.Record<string, unknown>;
};

/** Runs the program with a logger that keeps each warning, and gives its result and the warnings. */
function withWarnings<A, E>(program: Effect.Effect<A, E>) {
  const warnings: Warning[] = [];
  const keep = Logger.make(({ logLevel, message, fiber }) => {
    if (logLevel === 'Warn') {
      warnings.push({ message, annotations: fiber.getRef(References.CurrentLogAnnotations) });
    }
  });
  return program.pipe(
    Effect.map((result) => ({ result, warnings })),
    Effect.provide(Logger.layer([keep])),
  );
}

/** The text of the warning that a lost wake makes. */
const lostWake = 'A timed read of the log found events that no wake announced';

/** How many commits each test makes, some at once. */
const commits = 20;

/** The first `count` sync IDs that a client of `org:a` at sync ID 0 gets live from `log`, while `write` runs. */
const liveSyncIds = (
  log: Context.Service.Shape<typeof EventLog2.EventLog>,
  write: Effect.Effect<unknown, unknown>,
  count = commits,
) =>
  Effect.gen(function* () {
    const requests = yield* Queue.unbounded<LoadRequest>();
    const opened = yield* Queue.unbounded<true>();
    const reading = yield* feed(log, {
      organizationId: 'org-a',
      userId: 'u',
      lastSyncId: 0,
      loaded: ['org:a'],
      granted: Effect.succeed({ eager: ['org:a'], lazy: [] }),
      requests,
    }).pipe(
      Stream.tap(() => Queue.offer(opened, true)),
      Stream.flatMap((message: SyncMessage) =>
        Stream.fromIterable(message._tag === 'Deltas' ? message.deltas : []),
      ),
      Stream.take(count),
      Stream.runCollect,
      Effect.forkChild,
    );
    // The feed subscribes before its first message, so no commit after it is missed.
    yield* Queue.take(opened);
    yield* write;
    const deltas = yield* Fiber.join(reading).pipe(Effect.timeout('5 seconds'));
    return deltas.map((delta) => delta.syncId);
  });

/** Commits `commits` cards through `log`, five at a time. */
const writeMany = (log: Context.Service.Shape<typeof EventLog2.EventLog>) =>
  Effect.forEach(
    globalThis.Array.from({ length: commits }, (_, index) => `c${index + 1}`),
    (id) => log.commit('org-a', `t-${id}`, () => Effect.succeed([upsert(id)])),
    { concurrency: 5 },
  );

const inOrder = globalThis.Array.from({ length: commits }, (_, index) => index + 1);

test('commits at once in one process reach its connections in sync ID order', async () => {
  const syncIds = await Effect.runPromise(
    Effect.gen(function* () {
      const log = Context.get(yield* Layer.build(serverProcess()), EventLog2.EventLog);
      return yield* liveSyncIds(log, writeMany(log));
    }).pipe(Effect.scoped, Effect.provide(Database.DatabaseTest())),
  );
  expect(syncIds).toEqual(inOrder);
});

test('a commit wakes the connections of its own process, so it logs no lost wake', async () => {
  const { result: syncIds, warnings } = await Effect.runPromise(
    withWarnings(
      Effect.gen(function* () {
        const log = Context.get(yield* Layer.build(serverProcess()), EventLog2.EventLog);
        return yield* liveSyncIds(log, writeMany(log));
      }).pipe(Effect.scoped, Effect.provide(Database.DatabaseTest())),
    ),
  );
  expect(syncIds).toEqual(inOrder);
  expect(warnings.filter((warning) => String(warning.message).startsWith(lostWake))).toEqual([]);
});
