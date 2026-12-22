import type { Replayable } from '@repo/sync/contract/command';
import type { Contract } from '@repo/sync/contract/define';
import type { Stamps } from '@repo/sync/contract/fields';
import * as Manifest from '@repo/sync/contract/manifest';
import * as Cache from '@repo/sync/runtime/cache';
import * as Pool from '@repo/sync/runtime/pool';
import * as Transport from '@repo/sync/runtime/transport';
import { syncCacheKey } from '@repo/sync/types/records';
import * as ReportLog from '@repo/sync/ui/report-log';
import { Deferred, Effect, Fiber } from 'effect';
import type { Scope } from 'effect';
import { KeyValueStore } from 'effect/persistence';

const makeSessionMessageHandler = (onEnd: () => void) => (event: MessageEvent<unknown>) => {
  if (event.data === 'session-ended') {
    onEnd();
  }
};

const makeCacheRemovalHandler = (onEnd: () => void) => (event: StorageEvent) => {
  if (event.key === syncCacheKey && event.newValue === null) {
    onEnd();
  }
};

const notifyPeerTabs = (channel: BroadcastChannel | null) => {
  if (!channel) {
    return;
  }
  try {
    Reflect.apply(BroadcastChannel.prototype.postMessage, channel, ['session-ended']);
  } catch {
    // Peer broadcast is best-effort; local termination must still complete.
  }
};

export type ClientOptions = {
  readonly url: string;
  readonly connectionReady: Effect.Effect<void>;
  readonly stamps?: Stamps;
  readonly headers?: Readonly<globalThis.Record<string, string>>;
};

/**
 * One scope owns the reactive live-stream sync store, warm `KeyValueStore`
 * read cache, Effect RPC WebSocket transport, reports and session termination.
 */
export function acquireClient(
  contracts: ReadonlyArray<Contract>,
  commands: ReadonlyArray<Replayable>,
  options: ClientOptions,
): Effect.Effect<
  {
    readonly pool: ReturnType<typeof Pool.createPool>;
    readonly reports: ReturnType<typeof ReportLog.createReportLog>;
    readonly session: {
      readonly ended: Effect.Effect<'ended'>;
      readonly finish: (reason: 'ended') => Effect.Effect<void, unknown>;
    };
  },
  never,
  KeyValueStore.KeyValueStore | Scope.Scope
> {
  return Effect.gen(function* () {
    const reports = ReportLog.createReportLog();
    const { digest } = Manifest.manifestOf(contracts);
    const pool = Pool.createPool(commands, contracts, {
      stamps: options.stamps,
      report: reports.append,
    });
    yield* Cache.hydrateCache(pool, digest);
    const kvs = yield* KeyValueStore.KeyValueStore;
    const cacheWatcher = yield* Cache.watchCache(pool, digest);

    const ended = yield* Deferred.make<'ended'>();
    const resolveEnded = () => {
      Deferred.doneUnsafe(ended, Effect.succeed('ended' as const));
    };
    const channel = yield* Effect.acquireRelease(
      Effect.sync(() => {
        if (typeof globalThis.BroadcastChannel !== 'function') {
          return null;
        }
        try {
          return new globalThis.BroadcastChannel('eggers-dev:sync-session');
        } catch {
          return null;
        }
      }),
      (instance) =>
        Effect.sync(() => {
          instance?.close();
        }),
    );
    if (channel) {
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const onMessage = makeSessionMessageHandler(resolveEnded);
          channel.addEventListener('message', onMessage);
          return () => channel.removeEventListener('message', onMessage);
        }),
        (stop) => Effect.sync(stop),
      );
    }
    if (globalThis.window !== undefined) {
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const onStorage = makeCacheRemovalHandler(resolveEnded);
          globalThis.window.addEventListener('storage', onStorage);
          return () => globalThis.window.removeEventListener('storage', onStorage);
        }),
        (stop) => Effect.sync(stop),
      );
    }
    const onSessionEnded = () => {
      resolveEnded();
      notifyPeerTabs(channel);
    };

    const transportFiber = yield* options.connectionReady.pipe(
      Effect.andThen(
        Transport.connect(pool, {
          url: options.url,
          onSessionEnded,
          contracts,
          ...(options.headers ? { headers: options.headers } : {}),
        }),
      ),
      Effect.forkScoped,
    );

    return {
      pool,
      reports,
      session: {
        ended: Deferred.await(ended),
        finish: () =>
          Fiber.interrupt(transportFiber).pipe(
            Effect.andThen(Fiber.interrupt(cacheWatcher)),
            Effect.andThen(
              Effect.sync(() => {
                pool.clear();
              }),
            ),
            Effect.andThen(
              Cache.clearCache().pipe(Effect.provideService(KeyValueStore.KeyValueStore, kvs)),
            ),
          ),
      },
    };
  });
}
