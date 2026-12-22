import { expect, test } from 'bun:test';

import * as ClientApp from '@repo/application/ui/client';
import * as Define from '@repo/sync/contract/define';
import * as Manifest from '@repo/sync/contract/manifest';
import * as PoolState from '@repo/sync/testing/pool-state';
import { syncCacheKey } from '@repo/sync/types/records';
import { Effect, Layer, Option } from 'effect';
import { KeyValueStore } from 'effect/persistence';

const card = PoolState.testModel('Card', { id: 'string', title: 'string' });
const contract = Define.defineContract('cards', { records: [card], commands: [], loads: [] });

test('failing cache removal propagates into clientLifetime retry loop until deletion succeeds', async () => {
  const store = new Map<string, string>();
  let failRemove = true;
  let failureCount = 0;
  const kvsLayer = Layer.succeed(
    KeyValueStore.KeyValueStore,
    KeyValueStore.makeStringOnly({
      get: (key) => Effect.succeed(store.get(key)),
      set: (key, value) =>
        Effect.sync(() => {
          store.set(key, value);
        }),
      remove: (key) =>
        failRemove
          ? Effect.fail(
              new KeyValueStore.KeyValueStoreError({
                message: 'storage locked',
                method: 'remove',
                key,
              }),
            )
          : Effect.sync(() => {
              store.delete(key);
            }),
      clear: Effect.sync(() => {
        store.clear();
      }),
      size: Effect.sync(() => store.size),
      keys: Effect.sync(() => [...store.keys()]),
    }),
  );
  const { digest } = Manifest.manifestOf([contract]);
  store.set(
    syncCacheKey,
    JSON.stringify({
      ...PoolState.poolState({
        lastSyncId: 1,
        tables: { Card: [{ id: 'a', title: 'Private' }] },
      }),
      contract: digest,
    }),
  );
  const peer = new globalThis.BroadcastChannel('eggers-dev:sync-session');
  const appLayer = ClientApp.ClientApplication.layer(
    [{ kind: 'client-package', contract, localChanges: [] }],
    {
      url: 'ws://127.0.0.1:1',
      connectionReady: Effect.never,
    },
  ).pipe(Layer.provide(kvsLayer));
  try {
    const outcome = await Effect.runPromise(
      ClientApp.clientLifetime(
        appLayer,
        Effect.sync(() => {
          Reflect.apply(BroadcastChannel.prototype.postMessage, peer, ['session-ended']);
        }).pipe(Effect.andThen(Effect.never)),
        (_reason, retry) =>
          Effect.sync(() => {
            failureCount += 1;
            failRemove = false;
            retry();
          }),
      ),
    );
    expect(outcome).toBe('ended');
    expect(failureCount).toBe(1);
    expect(Option.isNone(Option.fromUndefinedOr(store.get(syncCacheKey)))).toBe(true);
  } finally {
    peer.close();
  }
});
