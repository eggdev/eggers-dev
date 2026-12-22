import * as Sessions2 from '@repo/sync/service/sessions';
import * as SessionEnded from '@repo/sync/types/session-ended';
import { Cause, Effect, Layer, Queue } from 'effect';
import { Socket } from 'effect/socket';

/**
 * The server end of a socket that a Durable Object holds. It is the part of
 * the `WebSocket` of `@cloudflare/workers-types` that this file uses, so the
 * package compiles with the DOM lib, and a test passes a fake.
 */
export type HibernatingSocket = {
  send: (message: string | ArrayBuffer | ArrayBufferView) => void;
  close: (code?: number, reason?: string) => void;
};

/** The part of `DurableObjectState` that holds the sockets. A Durable Object passes its `ctx`. */
export type HibernationState<S extends HibernatingSocket> = {
  acceptWebSocket: (socket: S, tags?: string[]) => void;
  getWebSockets: (tag?: string) => S[];
};

type Frame = string | Uint8Array;

/** The close code of a socket that the object holds with no session, after it slept. */
export const wokeCode = 1012;

const wokeReason = 'The server slept. Connect again.';

const closeError = (code: number, closeReason: string) =>
  new Socket.SocketError({ reason: new Socket.SocketCloseError({ code, closeReason }) });

/**
 * The sync sockets of one Durable Object, on the WebSocket hibernation API.
 * `acceptWebSocket` gives a socket no `message` event: the runtime calls
 * `webSocketMessage` on the object instead. So each socket has an inbox, and
 * the Effect socket that the RPC server reads takes from it. The object calls
 * `message` from `webSocketMessage`, and `closed` from `webSocketClose` and
 * `webSocketError`.
 *
 * The inboxes live in memory. After the object slept, a socket is still open
 * and has no inbox, no RPC client and no `Pull` stream. Its next message
 * closes it with code 1012, and so does `closeAsleep`, which runs after each
 * commit: a commit must reach each client, and a socket with no `Pull` stream
 * would miss it. The client connects again and pulls from its last sync ID.
 *
 * `accept` tags each socket with the user ID of its actor, and the runtime
 * keeps the tags while the object sleeps. So `Sessions.end` of
 * `SessionsLive` closes each socket of a user with code 4401, asleep or awake.
 */
export function hibernationSockets<S extends HibernatingSocket>(ctx: HibernationState<S>) {
  const inboxes = new Map<S, Queue.Queue<Frame, Socket.SocketError>>();

  /** The socket closed: its inbox fails with the close, and the RPC server stops serving it. */
  const closed = (socket: S, code: number, reason: string) => {
    const inbox = inboxes.get(socket);
    inboxes.delete(socket);
    if (inbox) {
      Queue.failCauseUnsafe(inbox, Cause.fail(closeError(code, reason)));
    }
  };

  /**
   * Closes the socket, and ends its inbox at once: the runtime need not call
   * `webSocketClose` for a close that the server starts. The close of a
   * socket that closed already does nothing.
   */
  const shut = (socket: S, code: number, reason: string) => {
    try {
      socket.close(code, reason);
    } catch {
      // The socket closed already.
    }
    closed(socket, code, reason);
  };

  /** An Effect socket over the inbox. A write to a socket that closed does nothing. */
  const socketOf = (socket: S, inbox: Queue.Queue<Frame, Socket.SocketError>) => {
    const write = (chunk: Frame | Socket.CloseEvent) =>
      Effect.suspend(() => {
        if (!inboxes.has(socket)) {
          return Effect.void;
        }
        if (Socket.isCloseEvent(chunk)) {
          return Effect.sync(() => shut(socket, chunk.code, chunk.reason ?? ''));
        }
        return Effect.try({
          try: () => socket.send(chunk),
          catch: (cause) =>
            new Socket.SocketError({ reason: new Socket.SocketWriteError({ cause }) }),
        });
      });
    return Socket.make({
      reader: Effect.succeed({
        pull: Queue.takeAll(inbox),
        upgrade: Socket.SocketUpgradeError.unsupported,
      }),
      writer: Effect.succeed({
        write,
        writeAll: (chunks) => Effect.forEach(chunks, write, { discard: true }),
      }),
    });
  };

  return {
    /**
     * Accepts the server end of a `WebSocketPair` on the hibernation API, with
     * its tags, and gives it as an Effect socket. Pass it to `SocketUpgrade`.
     */
    accept: (socket: S, tags: ReadonlyArray<string>) =>
      Effect.gen(function* () {
        const inbox = yield* Queue.make<Frame, Socket.SocketError>();
        ctx.acceptWebSocket(socket, [...tags]);
        inboxes.set(socket, inbox);
        return socketOf(socket, inbox);
      }),
    /** `webSocketMessage` of the object. A socket with no inbox slept: it closes with 1012. */
    message(socket: S, data: string | ArrayBuffer) {
      const inbox = inboxes.get(socket);
      if (!inbox) {
        shut(socket, wokeCode, wokeReason);
        return;
      }
      Queue.offerUnsafe(inbox, typeof data === 'string' ? data : new Uint8Array(data));
    },
    /** `webSocketClose` and `webSocketError` of the object. */
    closed,
    /** Closes each socket that has no inbox, so it slept, with 1012. Gives how many closed. */
    closeAsleep: Effect.sync(() => {
      const asleep = ctx.getWebSockets().filter((socket) => !inboxes.has(socket));
      for (const socket of asleep) {
        shut(socket, wokeCode, wokeReason);
      }
      return asleep.length;
    }),
    /**
     * `Sessions` over the tags of the sockets. `end` closes each socket of
     * the user with code 4401, also one that slept. The object is the one
     * process of the server, so no other process holds a socket of the user.
     */
    SessionsLive: Layer.succeed(Sessions2.Sessions)({
      track: () => Effect.void,
      end: (userId) =>
        Effect.sync(() => {
          const sockets = ctx.getWebSockets(userId);
          for (const socket of sockets) {
            shut(socket, SessionEnded.sessionEndedCode, 'The session ended.');
          }
          return { closed: sockets.length, othersTold: true };
        }),
    }),
  };
}
