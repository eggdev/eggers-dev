import type { Change } from '@repo/sync/types/protocol';
import { SyncRpcs } from '@repo/sync/types/protocol';
import type { Delta } from '@repo/sync/types/protocol';
import { Config, Context, Effect, Layer, PubSub, Stream } from 'effect';
import { HttpRouter, HttpServerRequest, HttpServerResponse } from 'effect/http';
import { RpcSerialization, RpcServer } from 'effect/rpc';

import { Database } from './database';
import type { DrizzleDatabase } from './database';
import { SocketUpgrade } from './hibernation';
import { commit, countChat, eventsAfter } from './repo';
import { chatDays } from './schema';

const organizationId = 'owner';
const group = 'org:owner';

const note = (id: string, title: unknown): Change => ({
  model: 'Note',
  id,
  action: 'upsert',
  data: { id, title },
  groups: [group],
});

/** The live events of this process. The runtime adds what a commit does besides, such as closing sockets that slept. */
export class Live extends Context.Service<
  Live,
  {
    readonly deltas: PubSub.PubSub<Delta>;
    readonly committed: Effect.Effect<void>;
  }
>()('spike/Live') {}

/** Commits one note, and tells each open `Pull` stream. */
const write = (
  db: DrizzleDatabase,
  live: Live['Service'],
  id: string,
  title: unknown,
  fail = false,
) =>
  commit(db, organizationId, id, [note(id, title)], fail).pipe(
    Effect.tap((syncId) =>
      PubSub.publish(live.deltas, {
        syncId,
        transactionId: id,
        changes: [note(id, title)],
      }),
    ),
    Effect.tap(() => live.committed),
  );

/** HTTP routes in the style of `apps/api/src/server.ts`: each layer adds to the one router. */
const routes = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* HttpRouter.HttpRouter;
    const db = yield* Database;
    const live = yield* Live;
    yield* router.add('GET', '/health', () => Effect.succeed(HttpServerResponse.text('ok')));
    // A setting read with Effect `Config`, as the API reads `SYNC_ORIGINS` today.
    const origins = yield* Config.String('SYNC_ORIGINS');
    yield* router.add('GET', '/config', () => HttpServerResponse.json({ SYNC_ORIGINS: origins }));
    yield* router.add('POST', '/notes', (request) =>
      Effect.gen(function* () {
        const url = new URL(request.url, 'http://space');
        const id = url.searchParams.get('id') ?? crypto.randomUUID();
        const fail = url.searchParams.get('fail') === '1';
        const result = yield* write(db, live, id, url.searchParams.get('title'), fail).pipe(
          Effect.map((syncId) => ({ status: 200, body: { syncId } })),
          Effect.catch((error) => Effect.succeed({ status: 409, body: { error: String(error) } })),
        );
        return yield* HttpServerResponse.json(result.body, { status: result.status });
      }).pipe(Effect.orDie),
    );
    // One insert of `rows` rows binds two parameters for each row, to find the limit of the engine.
    yield* router.add('POST', '/limits', (request) =>
      Effect.gen(function* () {
        const url = new URL(request.url, 'http://space');
        const rows = Number(url.searchParams.get('rows') ?? '10');
        const bytes = Number(url.searchParams.get('bytes') ?? '10');
        const outcome = yield* db
          .insert(chatDays)
          .values(
            Array.from({ length: rows }, (_, index) => ({
              day: `limit-${crypto.randomUUID()}-${'x'.repeat(index === 0 ? bytes : 1)}`,
              chats: index,
            })),
          )
          .pipe(
            Effect.as('ok'),
            Effect.catch((error) => Effect.succeed(String(error.cause ?? error))),
          );
        return yield* HttpServerResponse.json({ rows, parameters: rows * 2, bytes, outcome });
      }).pipe(Effect.orDie),
    );
    yield* router.add('GET', '/notes', () =>
      eventsAfter(db, organizationId, 0, [group]).pipe(
        Effect.flatMap((deltas) => HttpServerResponse.json(deltas)),
        Effect.orDie,
      ),
    );
    yield* router.add('GET', '/public/visitor', (request) =>
      HttpServerResponse.json({ visitor: request.headers['x-visitor-address'] ?? null }),
    );
    // A streamed answer, as the public chat writes one: each line leaves the object when it is made.
    yield* router.add('GET', '/public/stream', () =>
      Effect.succeed(
        HttpServerResponse.stream(
          Stream.fromIterable(['one', 'two', 'three']).pipe(
            Stream.mapEffect((piece) => Effect.as(Effect.sleep('400 millis'), `${piece}\n`)),
            Stream.encodeText,
          ),
          { contentType: 'application/x-ndjson' },
        ),
      ),
    );
    yield* router.add('POST', '/public/chat', () =>
      countChat(db, new Date().toISOString().slice(0, 10), 3).pipe(
        Effect.flatMap((taken) =>
          HttpServerResponse.json({ taken }, { status: taken ? 200 : 429 }),
        ),
        Effect.orDie,
      ),
    );
  }),
);

/**
 * The sync socket, as `packages/sync/runtime/server.server.ts` mounts it: the
 * RPC server upgrades the request itself, through `request.upgrade`. The one
 * change is `SocketUpgrade`: when the runtime gives one, the route uses it.
 */
const socketProtocol = Layer.effect(RpcServer.Protocol)(
  Effect.gen(function* () {
    const { httpEffect, protocol } = yield* RpcServer.makeProtocolWithHttpEffectWebsocket;
    const router = yield* HttpRouter.HttpRouter;
    yield* router.add('GET', '/sync', (request) =>
      Effect.gen(function* () {
        if (request.headers['origin'] === 'https://evil.example') {
          return HttpServerResponse.text('This origin may not open the sync socket.', {
            status: 403,
          });
        }
        const upgrade = (yield* SocketUpgrade) ?? request.upgrade;
        const tracked: HttpServerRequest.HttpServerRequest = Object.create(request, {
          upgrade: { value: upgrade },
        });
        return yield* httpEffect.pipe(
          Effect.provideService(HttpServerRequest.HttpServerRequest, tracked),
        );
      }),
    );
    return protocol;
  }),
);

/** `Push`, `Pull` and `Load` of the repo's own `SyncRpcs`, over the spike's log. */
const handlers = SyncRpcs.toLayer(
  Effect.gen(function* () {
    const db = yield* Database;
    const live = yield* Live;
    return {
      Push: ({ transactions }) =>
        Effect.forEach(transactions, (transaction) =>
          write(db, live, transaction.id, transaction.input).pipe(
            Effect.map((syncId) => ({
              transactionId: transaction.id,
              status: 'accepted' as const,
              syncId,
              reason: null,
            })),
            Effect.orDie,
          ),
        ),
      Pull: ({ lastSyncId, groups }, { headers }) =>
        Stream.unwrap(
          Effect.gen(function* () {
            // Subscribe before the backlog, so no event falls between the two.
            const subscription = yield* PubSub.subscribe(live.deltas);
            const backlog = yield* eventsAfter(db, organizationId, lastSyncId, [group, ...groups]);
            return Stream.concat(
              Stream.make(
                {
                  _tag: 'Groups' as const,
                  loaded: [group],
                  backfill: [],
                  actor: { userId: headers['x-spike-user'] ?? 'nobody', organizationId },
                },
                { _tag: 'Deltas' as const, deltas: backlog },
              ),
              Stream.fromSubscription(subscription).pipe(
                Stream.map((delta) => ({ _tag: 'Deltas' as const, deltas: [delta] })),
              ),
            );
          }).pipe(Effect.orDie),
        ),
      Load: () => Effect.void,
    };
  }),
);

/** The API without its HTTP server or database driver, as `api(database)` of `apps/api`. */
export function api<E, R>(runtime: Layer.Layer<Database | Live, E, R>) {
  return Layer.mergeAll(
    routes,
    RpcServer.layer(SyncRpcs).pipe(Layer.provide(socketProtocol), Layer.provide(handlers)),
  ).pipe(Layer.provide(RpcSerialization.layerJson), Layer.provide(runtime));
}
