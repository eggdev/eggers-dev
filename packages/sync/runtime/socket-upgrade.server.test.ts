import { afterEach, expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import * as HibernationServer from '@repo/sync/runtime/hibernation.server';
import type { HibernatingSocket } from '@repo/sync/runtime/hibernation.server';
import { SyncServer } from '@repo/sync/runtime/server.server';
import * as EventLog from '@repo/sync/service/event-log';
import * as Sessions2 from '@repo/sync/service/sessions';
import { SocketUpgrade } from '@repo/sync/service/socket-upgrade';
import { SyncGroups } from '@repo/sync/service/sync-groups';
import * as Database from '@repo/sync/testing/database';
import * as SessionEnded2 from '@repo/sync/types/session-ended';
import { Context, Effect, Layer } from 'effect';
import { HttpRouter } from 'effect/http';
import { RpcSerialization } from 'effect/rpc';

/**
 * The sync route of `SyncServer` in a Durable Object: the request has no
 * upgrade of its own, so the route takes the upgrade from `SocketUpgrade`,
 * and the socket lives on the hibernation API. The state and the socket are
 * fakes; the route, the RPC server and the sessions are the real ones.
 */

/** A socket whose sends and close each resolve a promise, so a test waits for an event. */
function fakeSocket() {
  const sent: unknown[] = [];
  const firstSend = Promise.withResolvers<unknown>();
  const closed = Promise.withResolvers<{ code: number | undefined; reason: string | undefined }>();
  const socket: HibernatingSocket = {
    send: (message) => {
      sent.push(message);
      firstSend.resolve(message);
    },
    close: (code, reason) => closed.resolve({ code, reason }),
  };
  return { socket, sent, firstSend: firstSend.promise, closed: closed.promise };
}

/** One life of the object: its sockets and its web handler. */
function space() {
  const open: { socket: HibernatingSocket; tags: ReadonlyArray<string> }[] = [];
  const sockets = HibernationServer.hibernationSockets<HibernatingSocket>({
    acceptWebSocket: (socket, tags = []) => {
      open.push({ socket, tags });
    },
    getWebSockets: (tag) =>
      open.filter((entry) => tag === undefined || entry.tags.includes(tag)).map((e) => e.socket),
  });
  // `x-dev-user-id: ended` is a user whose session ended.
  const actors = Layer.succeed(Actors)({
    fromHeaders: (headers) =>
      headers['x-dev-user-id'] === 'ended'
        ? Effect.die(new SessionEnded2.SessionEnded({ code: SessionEnded2.sessionEndedCode }))
        : Effect.succeed({ userId: headers['x-dev-user-id'] ?? 'nobody', organizationId: 'org' }),
  });
  const groups = Layer.succeed(SyncGroups)({
    groupsFor: () => Effect.succeed({ eager: ['org:org'], lazy: [] }),
    canUse: () => Effect.succeed(true),
  });
  const app = SyncServer<never>([], []).pipe(
    Layer.provide(EventLog.eventLog([], { rereadEvery: 'never' })),
    Layer.provide(Database.DatabaseTest()),
    Layer.provide(actors),
    Layer.provide(groups),
    Layer.provide(sockets.SessionsLive),
    Layer.provide(RpcSerialization.layerJson),
  );
  const web = HttpRouter.toWebHandler(app, { disableLogger: true });
  /** Opens the sync socket for `userId`, as the `fetch` of the object does. */
  const connect = (userId: string) => {
    const fake = fakeSocket();
    const upgraded = Promise.withResolvers<ReadonlyArray<string>>();
    const upgrade = (tags: ReadonlyArray<string>) =>
      Effect.suspend(() => {
        upgraded.resolve(tags);
        return sockets.accept(fake.socket, tags);
      });
    const served = web.handler(
      new Request('http://space/sync', {
        headers: { upgrade: 'websocket', 'x-dev-user-id': userId },
      }),
      Context.make(SocketUpgrade, upgrade),
    );
    return { ...fake, tags: upgraded.promise, served };
  };
  const endSession = (userId: string) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const sessions = yield* Sessions2.Sessions;
        return yield* sessions.end(userId);
      }).pipe(Effect.provide(sockets.SessionsLive)),
    );
  return { sockets, connect, endSession, dispose: web.dispose };
}

const spaces: ReturnType<typeof space>[] = [];
afterEach(async () => {
  await Promise.all(spaces.splice(0).map((each) => each.dispose()));
});

test('the sync route upgrades through SocketUpgrade, tagged with the user, and the RPC server answers on it', async () => {
  const object = space();
  spaces.push(object);
  const client = object.connect('user-a');
  expect(await client.tags).toEqual(['user-a']);
  object.sockets.message(client.socket, '{"_tag":"Ping"}');
  expect(await client.firstSend).toBe('{"_tag":"Pong"}');
});

test('Sessions.end closes the socket with 4401, and the route stops serving it', async () => {
  const object = space();
  spaces.push(object);
  const client = object.connect('user-a');
  await client.tags;
  expect(await object.endSession('user-a')).toEqual({ closed: 1, othersTold: true });
  expect(await client.closed).toEqual({
    code: SessionEnded2.sessionEndedCode,
    reason: 'The session ended.',
  });
  const response = await client.served;
  expect(response.status).toBe(204);
});

test('a socket with no session upgrades through SocketUpgrade with no tag, and closes with 4401', async () => {
  const object = space();
  spaces.push(object);
  const client = object.connect('ended');
  expect(await client.tags).toEqual([]);
  const closed = await client.closed;
  expect(closed.code).toBe(SessionEnded2.sessionEndedCode);
  const response = await client.served;
  expect(response.status).toBe(204);
});
