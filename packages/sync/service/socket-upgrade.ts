import { Context } from 'effect';
import type { Effect } from 'effect';
import type { HttpServerError } from 'effect/http';
import type { Socket } from 'effect/socket';

/** Turns the current request into a socket, tagged with `tags`, such as the user ID of its actor. */
export type Upgrade = (
  tags: ReadonlyArray<string>,
) => Effect.Effect<Socket.Socket, HttpServerError.HttpServerError>;

/**
 * How the sync route turns its request into a socket. With no value, the
 * route calls `request.upgrade`, as the Bun server of the tests gives it.
 * A Durable Object has no upgrade on its request: it accepts the server end of
 * a `WebSocketPair` on the hibernation API, so it puts its own upgrade in the
 * context of each request. The tags name the socket for `Sessions.end`, so it
 * can close the socket also while the object sleeps.
 */
export const SocketUpgrade = Context.Reference<Upgrade | null>('sync/SocketUpgrade', {
  defaultValue: () => null,
});
