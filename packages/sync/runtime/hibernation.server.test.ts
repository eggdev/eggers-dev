import { expect, test } from 'bun:test';

import * as HibernationServer from '@repo/sync/runtime/hibernation.server';
import type { HibernatingSocket, HibernationState } from '@repo/sync/runtime/hibernation.server';
import * as Sessions2 from '@repo/sync/service/sessions';
import * as SessionEnded from '@repo/sync/types/session-ended';
import { Effect, Exit } from 'effect';
import { Socket } from 'effect/socket';

/** The server end of a socket, as the runtime gives it to a Durable Object. */
type FakeSocket = HibernatingSocket & {
  readonly sent: unknown[];
  readonly closes: { code: number | undefined; reason: string | undefined }[];
};

/**
 * The sockets of one Durable Object as the runtime keeps them: open sockets
 * with their tags, which outlive each life of the object. A socket that
 * closes leaves the list, and a send or a close on it throws.
 */
function fakeState() {
  const open: { socket: FakeSocket; tags: ReadonlyArray<string> }[] = [];
  const state: HibernationState<FakeSocket> = {
    acceptWebSocket: (socket, tags = []) => {
      open.push({ socket, tags });
    },
    getWebSockets: (tag) =>
      open.filter((entry) => tag === undefined || entry.tags.includes(tag)).map((e) => e.socket),
  };
  const socket = (): FakeSocket => {
    const fake: FakeSocket = {
      sent: [],
      closes: [],
      send: (message) => {
        if (fake.closes.length > 0) {
          throw new Error('The socket is closed.');
        }
        fake.sent.push(message);
      },
      close: (code, reason) => {
        if (fake.closes.length > 0) {
          throw new Error('The socket is closed.');
        }
        fake.closes.push({ code, reason });
        open.splice(
          open.findIndex((entry) => entry.socket === fake),
          1,
        );
      },
    };
    return fake;
  };
  return { state, socket, tagsOf: (s: FakeSocket) => open.find((e) => e.socket === s)?.tags };
}

/** The next frames that the RPC server would read from the socket, or the error that ends it. */
const pullOnce = (socket: Socket.Socket) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const reader = yield* socket.reader;
        return yield* reader.pull;
      }),
    ).pipe(Effect.exit),
  );

const closeCodeOf = (exit: Exit.Exit<unknown, Socket.SocketError>) =>
  Exit.isFailure(exit) && exit.cause.reasons[0]?._tag === 'Fail'
    ? Reflect.get(exit.cause.reasons[0].error.reason, 'code')
    : undefined;

test('accept tags the socket, and a message reaches the reader of its Effect socket', async () => {
  const { state, socket, tagsOf } = fakeState();
  const sockets = HibernationServer.hibernationSockets(state);
  const server = socket();
  const effectSocket = await Effect.runPromise(sockets.accept(server, ['user-a']));
  expect(tagsOf(server)).toEqual(['user-a']);
  sockets.message(server, 'one');
  sockets.message(server, new TextEncoder().encode('two').buffer);
  const exit = await pullOnce(effectSocket);
  expect(Exit.isSuccess(exit) ? exit.value : []).toEqual(['one', new TextEncoder().encode('two')]);
});

test('a write sends a frame, and a close event closes the socket and ends its reader', async () => {
  const { state, socket } = fakeState();
  const sockets = HibernationServer.hibernationSockets(state);
  const server = socket();
  const effectSocket = await Effect.runPromise(sockets.accept(server, []));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const writer = yield* effectSocket.writer;
        yield* writer.write('hello');
        yield* writer.write(new Socket.CloseEvent(4408, 'Expired.'));
        // A write after the close does nothing, as a closed browser socket does.
        yield* writer.write('late');
      }),
    ),
  );
  expect(server.sent).toEqual(['hello']);
  expect(server.closes).toEqual([{ code: 4408, reason: 'Expired.' }]);
  expect(closeCodeOf(await pullOnce(effectSocket))).toBe(4408);
});

test('a close from the client ends the reader with its code', async () => {
  const { state, socket } = fakeState();
  const sockets = HibernationServer.hibernationSockets(state);
  const server = socket();
  const effectSocket = await Effect.runPromise(sockets.accept(server, []));
  const reading = pullOnce(effectSocket);
  sockets.closed(server, 1001, 'Going away.');
  expect(closeCodeOf(await reading)).toBe(1001);
});

test('after the object slept, a message on a socket with no inbox closes it with 1012', async () => {
  const { state, socket } = fakeState();
  const server = socket();
  await Effect.runPromise(HibernationServer.hibernationSockets(state).accept(server, ['user-a']));
  // The object is built again: the runtime kept the socket, and the inboxes are gone.
  const woken = HibernationServer.hibernationSockets(state);
  woken.message(server, '{"_tag":"Request"}');
  expect(server.closes).toEqual([
    { code: HibernationServer.wokeCode, reason: 'The server slept. Connect again.' },
  ]);
  expect(state.getWebSockets()).toEqual([]);
});

test('closeAsleep closes only the sockets with no inbox', async () => {
  const { state, socket } = fakeState();
  const slept = socket();
  await Effect.runPromise(HibernationServer.hibernationSockets(state).accept(slept, ['user-a']));
  const woken = HibernationServer.hibernationSockets(state);
  const awake = socket();
  await Effect.runPromise(woken.accept(awake, ['user-a']));
  expect(await Effect.runPromise(woken.closeAsleep)).toBe(1);
  expect(slept.closes.map((close) => close.code)).toEqual([HibernationServer.wokeCode]);
  expect(awake.closes).toEqual([]);
  expect(state.getWebSockets()).toEqual([awake]);
  // Nothing more slept, so a second call closes nothing.
  expect(await Effect.runPromise(woken.closeAsleep)).toBe(0);
});

test('Sessions.end closes each socket of the user with 4401, a sleeping one too', async () => {
  const { state, socket } = fakeState();
  const slept = socket();
  await Effect.runPromise(HibernationServer.hibernationSockets(state).accept(slept, ['user-a']));
  const woken = HibernationServer.hibernationSockets(state);
  const awake = socket();
  const other = socket();
  const awakeSocket = await Effect.runPromise(woken.accept(awake, ['user-a']));
  await Effect.runPromise(woken.accept(other, ['user-b']));
  const reading = pullOnce(awakeSocket);
  const ended = await Effect.runPromise(
    Effect.gen(function* () {
      const sessions = yield* Sessions2.Sessions;
      return yield* sessions.end('user-a');
    }).pipe(Effect.provide(woken.SessionsLive)),
  );
  expect(ended).toEqual({ closed: 2, othersTold: true });
  expect(slept.closes).toEqual([
    { code: SessionEnded.sessionEndedCode, reason: 'The session ended.' },
  ]);
  expect(awake.closes).toEqual([
    { code: SessionEnded.sessionEndedCode, reason: 'The session ended.' },
  ]);
  expect(other.closes).toEqual([]);
  // The RPC server stops serving the awake socket.
  expect(closeCodeOf(await reading)).toBe(SessionEnded.sessionEndedCode);
});
