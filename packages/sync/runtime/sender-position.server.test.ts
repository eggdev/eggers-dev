import { expect, test } from 'bun:test';

import { BunHttpServer } from '@effect/platform-bun';
import { Actors } from '@repo/identity/service/actors';
import { serverChange } from '@repo/sync/commands/server-change.server';
import * as Change from '@repo/sync/contract/change';
import * as Command from '@repo/sync/contract/command';
import * as Define from '@repo/sync/contract/define';
import * as Groups from '@repo/sync/contract/groups';
import * as Record from '@repo/sync/contract/record';
import * as Pool from '@repo/sync/runtime/pool';
import { SyncServer } from '@repo/sync/runtime/server.server';
import * as Transport from '@repo/sync/runtime/transport';
import * as EventLog from '@repo/sync/service/event-log';
import * as Sessions from '@repo/sync/service/sessions';
import { SyncGroups } from '@repo/sync/service/sync-groups';
import * as Database from '@repo/sync/testing/database';
import * as Protocol from '@repo/sync/types/protocol';
import { Effect, Layer, Schedule } from 'effect';
import { HttpRouter, HttpServer } from 'effect/http';
import { RpcClient, RpcSerialization } from 'effect/rpc';
import { Socket } from 'effect/socket';

/**
 * The sender of a transaction stops waiting for it, also when the transaction
 * writes only to a group that the client did not load, so no delta of it ever
 * reaches the client. The server, the socket, the engine and the pool are the
 * real ones. A card is in the lazy group of its board, which the client never
 * loads.
 */

const boards = Groups.defineGroup('board');
const cardRecord = Record.record('Card', {
  fields: { id: 'string', boardId: 'string', title: 'string' },
  groups: [boards.by('boardId')],
});
const addCard = Command.command('cards/add', {
  input: { id: 'string', boardId: 'string', title: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});
const cards = Define.defineContract('cards', {
  records: [cardRecord],
  commands: [addCard],
  loads: [],
});
const addCardLocal = Command.localChange(addCard, (draft, input) => draft.put(cardRecord, input));
const addCardServer = serverChange(addCard, {
  run: (input, { actor }) =>
    Effect.succeed([
      Change.upsertChange(cardRecord, input, { organizationId: actor.organizationId }),
    ]),
});

const organizationId = 'org';

const server = HttpRouter.serve(SyncServer<SyncGroups>([addCardServer], [cards])).pipe(
  Layer.provide(RpcSerialization.layerJson),
  Layer.provide(EventLog.eventLog([cards])),
  Layer.provide(Sessions.SessionsLive),
  Layer.provide(Database.DatabaseTest()),
  Layer.provide(
    Layer.succeed(Actors)({
      fromHeaders: () => Effect.succeed({ userId: 'user-a', organizationId }),
    }),
  ),
  Layer.provide(
    Layer.succeed(SyncGroups)({
      groupsFor: () =>
        Effect.succeed({ eager: [`org:${organizationId}`], lazy: [boards.of('b1')] }),
      canUse: () => Effect.succeed(true),
    }),
  ),
  Layer.provideMerge(BunHttpServer.layerTest),
);

const syncUrl = HttpServer.addressFormattedWith((address) =>
  Effect.succeed(`${address.replace('http', 'ws')}/sync`),
);

const socketClient = (url: string) =>
  RpcClient.layerProtocolSocket().pipe(
    Layer.provide(Socket.layerWebSocket(url)),
    Layer.provide(Layer.succeed(Socket.WebSocketConstructor)((target) => new WebSocket(target))),
    Layer.provide(RpcSerialization.layerJson),
  );

function sessionStays() {
  // The session does not end in this test.
}

const card = (id: string) => ({ id, boardId: 'b1', title: id });

/** `settled` once the pool waits for no transaction, or `waiting` after 5 seconds. */
const settledOrWaiting = (pool: ReturnType<typeof Pool.createPool>) =>
  Effect.raceFirst(
    Effect.sync(() => pool.snapshot().pending.length === 0).pipe(
      Effect.repeat({ until: (done) => done, schedule: Schedule.spaced('20 millis') }),
      Effect.as('settled' as const),
    ),
    Effect.as(Effect.sleep('5 seconds'), 'waiting' as const),
  );

test('a transaction into a group that the client did not load stops waiting', async () => {
  const pool = Pool.createPool([addCardLocal], cards);
  pool.run(addCard, card('c1'));
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const url = yield* syncUrl;
      return yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(Protocol.SyncRpcs);
        yield* Effect.forkScoped(Transport.engine(pool, client, 'digest', sessionStays));
        return yield* settledOrWaiting(pool);
      }).pipe(Effect.scoped, Effect.provide(socketClient(url)));
    }).pipe(Effect.provide(server)),
  );
  expect(pool.loadedGroups()).not.toContain(boards.of('b1'));
  expect(result).toBe('settled');
  expect(pool.lastSyncId()).toBeGreaterThan(0);
}, 30_000);

test('a transaction accepted while no pull heard of it stops waiting on the next connection', async () => {
  const pool = Pool.createPool([addCardLocal], cards);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const url = yield* syncUrl;
      // On the first connection, a first write settles, so the client holds
      // a sync ID past 0. Then its socket closes.
      pool.run(addCard, card('c0'));
      yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(Protocol.SyncRpcs);
        yield* Effect.forkScoped(Transport.engine(pool, client, 'digest', sessionStays));
        yield* Effect.sync(() => pool.snapshot().pending.length === 0).pipe(
          Effect.repeat({ until: (done) => done, schedule: Schedule.spaced('20 millis') }),
        );
      }).pipe(Effect.scoped, Effect.provide(socketClient(url)));
      const before = pool.lastSyncId();
      // The push goes on a socket with no pull, so no pull hears that the
      // server accepted it, as when the socket drops right after the push.
      pool.run(addCard, card('c1'));
      const outcomes = yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(Protocol.SyncRpcs);
        const batch = pool.unsent();
        pool.markSent(
          batch.map((transaction) => transaction.id),
          true,
        );
        return yield* client.Push({ transactions: batch });
      }).pipe(Effect.scoped, Effect.provide(socketClient(url)));
      pool.settle(outcomes);
      const waitingAfterPush = pool.snapshot().pending.length;
      // The next connection pulls from the old position. No event of its
      // groups follows it, so only the delta at the head moves it past the write.
      const end = yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(Protocol.SyncRpcs);
        yield* Effect.forkScoped(Transport.engine(pool, client, 'digest', sessionStays));
        return yield* settledOrWaiting(pool);
      }).pipe(Effect.scoped, Effect.provide(socketClient(url)));
      return { before, outcomes, waitingAfterPush, end };
    }).pipe(Effect.provide(server)),
  );
  expect(result.outcomes).toMatchObject([{ status: 'accepted' }]);
  const accepted = result.outcomes[0]?.syncId ?? 0;
  expect(result.before).toBeGreaterThan(0);
  expect(accepted).toBeGreaterThan(result.before);
  expect(result.waitingAfterPush).toBe(1);
  expect(result.end).toBe('settled');
  expect(pool.loadedGroups()).not.toContain(boards.of('b1'));
  expect(pool.lastSyncId()).toBe(accepted);
}, 30_000);
