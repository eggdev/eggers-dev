import { Wake } from '@repo/sync/service/wake';
import { Effect, Layer, Stream } from 'effect';

/**
 * The wake of a server that runs as one process: the Durable Object, or the
 * Bun API over one SQLite file. No other process shares the database, so a
 * signal has no one to reach. It sends nothing, and hears nothing.
 */
export const WakeLocal = Layer.succeed(Wake)(
  Wake.of({
    send: () => Effect.void,
    sendOnCommit: () => Effect.void,
    signals: Stream.never,
  }),
);
