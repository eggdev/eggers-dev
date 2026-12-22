import { BunHttpServer } from '@effect/platform-bun';
import type { GithubSource } from '@repo/bank/service/github-source';
import * as Github from '@repo/bank/testing/github';
import type { Actors } from '@repo/identity/service/actors';
import type { ServiceTokens } from '@repo/identity/service/service-tokens';
import * as Actor from '@repo/identity/testing/actor';
import * as Jobs from '@repo/jobs/testing/jobs';
import type { DecisionModel } from '@repo/model/service/decision-model';
import type { Model } from '@repo/model/service/model';
import * as Spend from '@repo/model/service/spend';
import * as Decision from '@repo/model/testing/decision';
import * as Model2 from '@repo/model/testing/model';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import * as Database2 from '@repo/sync/service/database';
import * as Database3 from '@repo/sync/testing/database';
import type { SyncMessage } from '@repo/sync/types/protocol';
import { Deferred, Effect, Layer } from 'effect';
import { HttpServer } from 'effect/http';
import { RpcClient, RpcSerialization } from 'effect/rpc';
import { Socket } from 'effect/socket';

import * as Server from '@/server';

/**
 * The whole API on a test HTTP server, over a fresh SQLite database in
 * memory that refuses what a Durable Object refuses, with these actors. The
 * job boards answer from `boards`, and the model is `model`, not connected by
 * default, so no test calls the network.
 */
export function testServerWith(
  actors: Layer.Layer<Actors>,
  boards = Jobs.JobBoardsTest(),
  model: Layer.Layer<Model> = Model2.ModelNotConnected,
  serviceTokens: Layer.Layer<ServiceTokens> = Actor.ServiceTokensTest(),
  github: Layer.Layer<GithubSource> = Github.GithubSourceTest(),
  decision: Layer.Layer<DecisionModel> = Decision.DecisionModelNotConnected,
) {
  return Server.api(Database3.DatabaseTest()).pipe(
    Layer.provide(actors),
    Layer.provide(serviceTokens),
    Layer.provide(boards),
    Layer.provide(github),
    Layer.provide(model),
    Layer.provide(decision),
    Layer.provide(Layer.succeed(Spend.ModelSpend)(Spend.memorySpend())),
    Layer.provide(Actor.OwnerTest()),
    Layer.provideMerge(BunHttpServer.layerTest),
  );
}

/** The whole API on a test HTTP server, over a fresh in-memory database. */
export const testServer = testServerWith(Actor.ActorsTest());

/**
 * The API over a database that the test provides, such as `DatabaseTest()`,
 * so the test can reach the database too. The API is one process.
 */
export const apiProcess = () =>
  Server.api(
    Layer.merge(
      Layer.effect(Database2.Database)(
        Effect.gen(function* () {
          return yield* Database2.Database;
        }),
      ),
      WakeLocal,
    ),
  ).pipe(
    Layer.provide(Actor.ActorsTest()),
    Layer.provide(Actor.ServiceTokensTest()),
    Layer.provide(Jobs.JobBoardsTest()),
    Layer.provide(Github.GithubSourceTest()),
    Layer.provide(Model2.ModelNotConnected),
    Layer.provide(Decision.DecisionModelNotConnected),
    Layer.provide(Layer.succeed(Spend.ModelSpend)(Spend.memorySpend())),
    Layer.provide(Actor.OwnerTest()),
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
