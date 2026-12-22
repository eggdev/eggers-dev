import { afterEach, expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import * as Define from '@repo/sync/contract/define';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Manifest from '@repo/sync/contract/manifest';
import * as Record from '@repo/sync/contract/record';
import * as HibernationServer from '@repo/sync/runtime/hibernation.server';
import type { HibernatingSocket } from '@repo/sync/runtime/hibernation.server';
import { SyncServer } from '@repo/sync/runtime/server.server';
import * as EventLog2 from '@repo/sync/service/event-log';
import { SocketUpgrade } from '@repo/sync/service/socket-upgrade';
import { SyncGroups } from '@repo/sync/service/sync-groups';
import * as Database from '@repo/sync/testing/database';
import type { Change } from '@repo/sync/types/protocol';
import { Clock, Context, Effect, Layer, PubSub } from 'effect';
import type { Duration } from 'effect';
import { HttpRouter } from 'effect/http';
import { RpcSerialization } from 'effect/rpc';

/**
 * A Durable Object stays awake while a timer of it is pending. So a server
 * built for one, with `rereadEvery: 'never'`, must hold no pending sleep
 * when it is idle, also with a live reader that a connection follows.
 */

/** The clock of the runtime, with a count of the sleeps that have not ended. */
function countingClock() {
  const base = Context.get(Context.empty(), Clock.Clock);
  let pending = 0;
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => base.currentTimeMillisUnsafe(),
    currentTimeMillis: base.currentTimeMillis,
    currentTimeNanosUnsafe: () => base.currentTimeNanosUnsafe(),
    currentTimeNanos: base.currentTimeNanos,
    monotonicTimeNanosUnsafe: () => base.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: base.monotonicTimeNanos,
    sleep: (duration: Duration.Duration) =>
      Effect.suspend(() => {
        pending += 1;
        return base.sleep(duration).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              pending -= 1;
            }),
          ),
        );
      }),
  };
  return { clock, pending: () => pending };
}

const cardRecord = Record.record('Card', {
  fields: { id: 'string', title: 'string' },
  groups: [EngineGroups.organizationGroup.ofScope],
});
const cards = Define.defineContract('cards', { records: [cardRecord], commands: [], loads: [] });
const card: Change = {
  model: 'Card',
  id: 'a',
  action: 'upsert',
  data: { id: 'a', title: 'a' },
  groups: ['org:a'],
};

/** Commits one card while a connection follows the log, and gives the pending sleeps then. */
const idleAfterCommit = (options: Parameters<typeof EventLog2.eventLog>[1]) => {
  const counting = countingClock();
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const log = yield* EventLog2.EventLog;
        const subscription = yield* log.subscribe('org-a');
        yield* log.commit('org-a', 't1', () => Effect.succeed([card]));
        const delta = yield* PubSub.take(subscription);
        return { delta: delta.transactionId, pending: counting.pending() };
      }),
    ).pipe(
      Effect.provide(
        EventLog2.eventLog([cards], options).pipe(Layer.provide(Database.DatabaseTest())),
      ),
      Effect.provideService(Clock.Clock, counting.clock),
    ),
  );
};

test('an event log that never rereads holds no pending timer when idle', async () => {
  expect(await idleAfterCommit({ rereadEvery: 'never' })).toEqual({ delta: 't1', pending: 0 });
});

test('the timed reread of the default event log is a pending timer, so the count sees one', async () => {
  const idle = await idleAfterCommit({});
  expect(idle.pending).toBeGreaterThan(0);
});

test('committed runs after each commit that appends, and not after a resent one', async () => {
  let committed = 0;
  const heads = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* EventLog2.EventLog;
      yield* log.commit('org-a', 't1', () => Effect.succeed([card]));
      yield* log.commit('org-a', 't1', () => Effect.succeed([card]));
      yield* log.commit('org-a', 't2', () => Effect.fail('refused')).pipe(Effect.ignore);
      return yield* log.head('org-a');
    }).pipe(
      Effect.provide(
        EventLog2.eventLog([cards], {
          rereadEvery: 'never',
          committed: Effect.sync(() => {
            committed += 1;
          }),
        }).pipe(Layer.provide(Database.DatabaseTest())),
      ),
    ),
  );
  expect({ heads, committed }).toEqual({ heads: 1, committed: 1 });
});

const disposers: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(disposers.splice(0).map((dispose) => dispose()));
});

test('the sync server of a Durable Object holds no pending timer with an open Pull stream', async () => {
  const counting = countingClock();
  const open: HibernatingSocket[] = [];
  const sockets = HibernationServer.hibernationSockets<HibernatingSocket>({
    acceptWebSocket: (socket) => {
      open.push(socket);
    },
    getWebSockets: () => open,
  });
  const actors = Layer.succeed(Actors)({
    fromHeaders: () => Effect.succeed({ userId: 'user-a', organizationId: 'org-a' }),
  });
  const groups = Layer.succeed(SyncGroups)({
    groupsFor: () => Effect.succeed({ eager: ['org:a'], lazy: [] }),
    canUse: () => Effect.succeed(true),
  });
  const app = SyncServer<never>([], [cards]).pipe(
    Layer.provide(
      EventLog2.eventLog([cards], { rereadEvery: 'never', committed: sockets.closeAsleep }),
    ),
    Layer.provide(Database.DatabaseTest()),
    Layer.provide(actors),
    Layer.provide(groups),
    Layer.provide(sockets.SessionsLive),
    Layer.provide(RpcSerialization.layerJson),
    Layer.provide(Layer.succeed(Clock.Clock)(counting.clock)),
  );
  const web = HttpRouter.toWebHandler(app, { disableLogger: true });
  disposers.push(web.dispose);
  const server = Promise.withResolvers<HibernatingSocket>();
  const firstAnswer = Promise.withResolvers<unknown>();
  const socket: HibernatingSocket = {
    send: (message) => firstAnswer.resolve(message),
    close: () => {
      open.length = 0;
    },
  };
  const upgrade = (tags: ReadonlyArray<string>) =>
    Effect.tap(sockets.accept(socket, tags), () => Effect.sync(() => server.resolve(socket)));
  void web.handler(
    new Request('http://space/sync', { headers: { upgrade: 'websocket' } }),
    Context.make(SocketUpgrade, upgrade),
  );
  sockets.message(
    await server.promise,
    JSON.stringify({
      _tag: 'Request',
      id: '1',
      tag: 'Pull',
      payload: { lastSyncId: 0, groups: [], contract: Manifest.manifestOf([cards]).digest },
      headers: [],
    }),
  );
  const answer = String(await firstAnswer.promise);
  expect(answer).toContain('Groups');
  expect(counting.pending()).toBe(0);
});
