import { expect, test } from 'bun:test';

import * as Define from '@repo/sync/contract/define';
import * as Manifest from '@repo/sync/contract/manifest';
import * as Cache from '@repo/sync/runtime/cache';
import * as PoolState from '@repo/sync/testing/pool-state';
import { syncCacheKey } from '@repo/sync/types/records';
import * as ClientRuntime from '@repo/sync/ui/client-runtime';
import { Effect } from 'effect';
import { KeyValueStore } from 'effect/persistence';

const card = PoolState.testModel('Card', { id: 'string', title: 'string' });
const contract = Define.defineContract('cards', { records: [card], commands: [], loads: [] });

test('peer session-ended BroadcastChannel event ends session and finish clears pool and cache without watcher race', async () => {
  const peer = new globalThis.BroadcastChannel('eggers-dev:sync-session');
  try {
    const result = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const client = yield* ClientRuntime.acquireClient([contract], [], {
            url: 'ws://127.0.0.1:1',
            connectionReady: Effect.never,
          });
          client.pool.load(
            PoolState.poolState({
              lastSyncId: 2,
              tables: { Card: [{ id: 'a', title: 'Private' }] },
            }),
          );
          const { digest } = Manifest.manifestOf([contract]);
          yield* Cache.writeCache(client.pool, digest);
          const beforeClear = client.pool.get(card, 'a')?.title;
          Reflect.apply(BroadcastChannel.prototype.postMessage, peer, ['session-ended']);
          const reason = yield* client.session.ended;
          yield* client.session.finish(reason);
          yield* Effect.promise(
            () =>
              new Promise<void>((resolve) => {
                setTimeout(resolve, 20);
              }),
          );
          const kvs = yield* KeyValueStore.KeyValueStore;
          const afterCache = yield* kvs.get(syncCacheKey);
          return {
            reason,
            beforeClear,
            afterTitle: client.pool.get(card, 'a')?.title,
            afterCache,
          };
        }).pipe(Effect.provide(KeyValueStore.layerMemory)),
      ),
    );
    expect(result).toEqual({
      reason: 'ended',
      beforeClear: 'Private',
      afterTitle: undefined,
      afterCache: undefined,
    });
  } finally {
    peer.close();
  }
});

test('local termination still completes if BroadcastChannel.postMessage throws on 4401 close', async () => {
  const original = BroadcastChannel.prototype.postMessage;
  BroadcastChannel.prototype.postMessage = () => {
    throw new Error('channel closed');
  };
  const server = Bun.serve({
    port: 0,
    fetch(req, srv) {
      if (srv.upgrade(req)) {
        return;
      }
      return new Response('upgrade required', { status: 426 });
    },
    websocket: {
      open(ws) {
        ws.close(4401, 'session ended');
      },
      message() {},
    },
  });
  try {
    const result = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const client = yield* ClientRuntime.acquireClient([contract], [], {
            url: `ws://127.0.0.1:${server.port}/sync`,
            connectionReady: Effect.void,
          });
          const reason = yield* client.session.ended;
          yield* client.session.finish(reason);
          return reason;
        }).pipe(Effect.provide(KeyValueStore.layerMemory)),
      ),
    );
    expect(result).toBe('ended');
  } finally {
    server.stop(true);
    BroadcastChannel.prototype.postMessage = original;
  }
});
