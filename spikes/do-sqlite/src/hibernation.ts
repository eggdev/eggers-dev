import { Context, Effect, Queue } from 'effect';
import type { HttpServerError } from 'effect/http';
import { Socket } from 'effect/socket';

/**
 * How the server turns the current request into a socket. With no value, the
 * sync route calls `request.upgrade`, as the Bun server of the tests gives
 * it. The Durable Object puts its own upgrade in the context of the request.
 */
export const SocketUpgrade = Context.Reference<Effect.Effect<
  Socket.Socket,
  HttpServerError.HttpServerError
> | null>('spike/SocketUpgrade', { defaultValue: () => null });

type Frame = string | Uint8Array;

const closeError = (code: number, closeReason?: string) =>
  new Socket.SocketError({ reason: new Socket.SocketCloseError({ code, closeReason }) });

/** The close code of a socket that the Durable Object holds with no session, after it slept. */
const wokeCode = 1012;

/**
 * The sockets of one Durable Object, on the WebSocket hibernation API.
 * `acceptWebSocket` gives no `message` event: the runtime calls
 * `webSocketMessage` on the object. So each socket has an inbox, and the
 * Effect socket of the RPC server reads from it.
 *
 * The inbox lives in memory. After the object slept, a socket is still open
 * and has no inbox, no RPC client and no `Pull` stream. `closeAsleep` closes
 * each such socket with code 1012, and the client of the sync engine connects
 * and pulls again from its last sync ID.
 */
export function hibernationSockets(ctx: DurableObjectState) {
  const inboxes = new Map<WebSocket, Queue.Queue<Frame, Socket.SocketError>>();
  const drop = (socket: WebSocket) => {
    try {
      socket.close(wokeCode, 'The server slept. Connect again.');
    } catch {
      // The socket closed already.
    }
  };
  return {
    /** Accepts the server end of a pair, and gives it as an Effect socket. */
    accept: (socket: WebSocket) =>
      Effect.gen(function* () {
        const inbox = yield* Queue.make<Frame, Socket.SocketError>();
        ctx.acceptWebSocket(socket);
        inboxes.set(socket, inbox);
        const write = (chunk: Frame | Socket.CloseEvent) =>
          Effect.try({
            try: () =>
              Socket.isCloseEvent(chunk)
                ? socket.close(chunk.code, chunk.reason)
                : socket.send(chunk),
            catch: (cause) =>
              new Socket.SocketError({ reason: new Socket.SocketWriteError({ cause }) }),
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
      }),
    /** `webSocketMessage` of the object. A socket with no inbox slept: it closes, and its client connects again. */
    message(socket: WebSocket, data: string | ArrayBuffer) {
      const inbox = inboxes.get(socket);
      if (!inbox) {
        drop(socket);
        return;
      }
      Queue.offerUnsafe(inbox, typeof data === 'string' ? data : new Uint8Array(data));
    },
    /** `webSocketClose` and `webSocketError` of the object. */
    closed(socket: WebSocket, code: number, reason: string) {
      const inbox = inboxes.get(socket);
      inboxes.delete(socket);
      if (inbox) {
        Effect.runSync(Queue.fail(inbox, closeError(code, reason)));
      }
    },
    /** Closes each socket that has no session in memory. Call it after a commit. */
    closeAsleep() {
      let closed = 0;
      for (const socket of ctx.getWebSockets()) {
        if (!inboxes.has(socket)) {
          drop(socket);
          closed += 1;
        }
      }
      return closed;
    },
    awake: () => inboxes.size,
  };
}
