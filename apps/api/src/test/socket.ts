import { BunHttpServer } from '@effect/platform-bun';
import type { GithubSource } from '@repo/bank/service/github-source';
import { GithubSourceTest } from '@repo/bank/testing/github';
import type { Actors } from '@repo/identity/service/actors';
import type { ServiceTokens } from '@repo/identity/service/service-tokens';
import { ActorsTest, OwnerTest, ServiceTokensTest } from '@repo/identity/testing/actor';
import { JobBoardsTest } from '@repo/jobs/testing/jobs';
import type { DecisionModel } from '@repo/model/service/decision-model';
import type { Model } from '@repo/model/service/model';
import { ModelSpend, memorySpend } from '@repo/model/service/spend';
import { DecisionModelNotConnected } from '@repo/model/testing/decision';
import { ModelNotConnected } from '@repo/model/testing/model';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import { Database } from '@repo/sync/service/database';
import { DatabaseTest } from '@repo/sync/testing/database';
import type { SyncMessage } from '@repo/sync/types/protocol';
import { Deferred, Effect, Layer } from 'effect';
import { HttpServer } from 'effect/http';
import { RpcClient, RpcSerialization } from 'effect/rpc';
import { Socket } from 'effect/socket';

import { api } from '@/server';

/**
 * The whole API on a test HTTP server, over a fresh SQLite database in
 * memory that refuses what a Durable Object refuses, with these actors. The
 * job boards answer from `boards`, and the model is `model`, not connected by
 * default, so no test calls the network.
 */
export function testServerWith(
  actors: Layer.Layer<Actors>,
  boards = JobBoardsTest(),
  model: Layer.Layer<Model> = ModelNotConnected,
  serviceTokens: Layer.Layer<ServiceTokens> = ServiceTokensTest(),
  github: Layer.Layer<GithubSource> = GithubSourceTest(),
  decision: Layer.Layer<DecisionModel> = DecisionModelNotConnected,
) {
  return api(DatabaseTest()).pipe(
    Layer.provide(actors),
    Layer.provide(serviceTokens),
    Layer.provide(boards),
    Layer.provide(github),
    Layer.provide(model),
    Layer.provide(decision),
    Layer.provide(Layer.succeed(ModelSpend)(memorySpend())),
    Layer.provide(OwnerTest()),
    Layer.provideMerge(BunHttpServer.layerTest),
  );
}

/** The whole API on a test HTTP server, over a fresh in-memory database. */
export const testServer = testServerWith(ActorsTest());

/**
 * The API over a database that the test provides, such as `DatabaseTest()`,
 * so the test can reach the database too. The API is one process.
 */
export const apiProcess = () =>
  api(
    Layer.merge(
      Layer.effect(Database)(
        Effect.gen(function* () {
          return yield* Database;
        }),
      ),
      WakeLocal,
    ),
  ).pipe(
    Layer.provide(ActorsTest()),
    Layer.provide(ServiceTokensTest()),
    Layer.provide(JobBoardsTest()),
    Layer.provide(GithubSourceTest()),
    Layer.provide(ModelNotConnected),
    Layer.provide(DecisionModelNotConnected),
    Layer.provide(Layer.succeed(ModelSpend)(memorySpend())),
    Layer.provide(OwnerTest()),
    Layer.provideMerge(BunHttpServer.layerTest),
  );

/** The sync socket URL of the test server. */
export const syncUrl = HttpServer.addressFormattedWith((address) =>
  Effect.succeed(`${address.replace('http', 'ws')}/sync`),
);

/** An RPC client over a real socket. `userId` names the development actor of the connection. */
export function socketClient(url: string, userId?: string) {
  const constructor = Layer.succeed(Socket.WebSocketConstructor)(
    (target) => new WebSocket(target, { headers: userId ? { 'x-dev-user-id': userId } : {} }),
  );
  return RpcClient.layerProtocolSocket().pipe(
    Layer.provide(Socket.layerWebSocket(url)),
    Layer.provide(constructor),
    Layer.provide(RpcSerialization.layerJson),
  );
}

/**
 * An RPC client over a real socket, as `socketClient` gives, and the close
 * code of its first socket. `closed` waits for that close.
 */
export const watchedSocketClient = (url: string) =>
  Effect.gen(function* () {
    const code = yield* Deferred.make<number>();
    const constructor = Layer.succeed(Socket.WebSocketConstructor)((target) => {
      const socket = new WebSocket(target);
      socket.addEventListener('close', (event) => {
        Deferred.doneUnsafe(code, Effect.succeed(event.code));
      });
      return socket;
    });
    const client = RpcClient.layerProtocolSocket().pipe(
      Layer.provide(Socket.layerWebSocket(url)),
      Layer.provide(constructor),
      Layer.provide(RpcSerialization.layerJson),
    );
    return { client, code };
  });

/** The deltas of a message, for tests that only read deltas. */
export const deltasOnly = (message: SyncMessage) =>
  message._tag === 'Deltas' ? message.deltas : [];
