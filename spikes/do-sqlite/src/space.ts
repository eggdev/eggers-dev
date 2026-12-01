import { SqliteClient } from '@effect/sql-sqlite-do';
import type { Delta } from '@repo/sync/types/protocol';
import { DurableObject } from 'cloudflare:workers';
import * as DoDrizzle from 'drizzle-orm/effect-sqlite-do';
import { ConfigProvider, Context, Effect, Layer, PubSub } from 'effect';
import { HttpRouter } from 'effect/http';

import { api, Live } from './app';
import { Database, migrateAll } from './database';
import { hibernationSockets, SocketUpgrade } from './hibernation';

export type Env = { readonly SPACE: DurableObjectNamespace<Space>; readonly SYNC_ORIGINS: string };

/** The RPC client's ping and the server's pong, as `RpcSerialization.layerJson` writes them. */
const ping = '{"_tag":"Ping"}';
const pong = '{"_tag":"Pong"}';

/** How many times this isolate built the object, so a test sees that it slept. */
let builds = 0;

/**
 * The owner's space: the SQLite database, the HTTP routes, the sync socket
 * and the alarm, in one Durable Object.
 */
export class Space extends DurableObject<Env> {
  private readonly sockets = hibernationSockets(this.ctx);
  private readonly handler: (
    request: Request,
    context?: Context.Context<never>,
  ) => Promise<Response>;
  private readonly build: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    builds += 1;
    this.build = builds;
    // The runtime answers the RPC client's ping while the object sleeps, so a ping does not wake it.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(ping, pong));
    const sockets = this.sockets;
    // The driver takes the storage, not only `storage.sql`: a transaction is `storage.transaction()`.
    const database = Layer.effect(Database)(
      Effect.tap(DoDrizzle.makeWithDefaults({}), (db) => Effect.orDie(migrateAll(db))),
    ).pipe(Layer.provide(SqliteClient.layer({ storage: ctx.storage })));
    const live = Layer.effect(Live)(
      Effect.map(PubSub.unbounded<Delta>(), (deltas) => ({
        deltas,
        committed: Effect.sync(() => {
          sockets.closeAsleep();
        }),
      })),
    );
    // The layer builds here, once for each life of the object, and migrates before the first request.
    // Effect `Config` reads the vars and secrets of the Worker, with no `process.env`.
    const settings = ConfigProvider.layer(
      ConfigProvider.fromEnv({ env: { SYNC_ORIGINS: env.SYNC_ORIGINS } }),
    );
    const { handler } = HttpRouter.toWebHandler(
      api(Layer.merge(database, live)).pipe(Layer.provide(settings)),
      { disableLogger: true },
    );
    this.handler = handler;
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/debug') {
      return Response.json({
        build: this.build,
        open: this.ctx.getWebSockets().length,
        awake: this.sockets.awake(),
        alarm: await this.ctx.storage.getAlarm(),
      });
    }
    if (url.pathname === '/alarm') {
      await this.ctx.storage.setAlarm(Date.now() + Number(url.searchParams.get('in') ?? '1000'));
      return new Response('set');
    }
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return this.handler(request);
    }
    // The sync route runs until its socket closes, so the 101 goes out when the route upgrades.
    const pair = new WebSocketPair();
    const upgraded = Promise.withResolvers<null>();
    const upgrade = Effect.suspend(() => {
      upgraded.resolve(null);
      return this.sockets.accept(pair[1]);
    });
    const refused = this.handler(request, Context.make(SocketUpgrade, upgrade));
    const first = await Promise.race([refused, upgraded.promise]);
    return first ?? new Response(null, { status: 101, webSocket: pair[0] });
  }

  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    this.sockets.message(socket, message);
  }

  override webSocketClose(socket: WebSocket, code: number, reason: string) {
    this.sockets.closed(socket, code, reason);
  }

  override webSocketError(socket: WebSocket) {
    this.sockets.closed(socket, 1011, 'The socket failed.');
  }

  /** The alarm in place of the cron and the job tick: it commits as a job would. */
  override async alarm() {
    const id = `alarm-${Date.now()}`;
    await this.handler(
      new Request(`http://space/notes?id=${id}&title=from-the-alarm`, { method: 'POST' }),
    );
  }
}
