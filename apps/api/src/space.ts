import { getContainer } from '@cloudflare/containers';
import type { Container } from '@cloudflare/containers';
import * as GithubSource from '@repo/bank/service/github-source';
import * as ApplyGuide from '@repo/jobs/service/apply-guide';
import * as HackerNews from '@repo/jobs/service/hacker-news';
import * as JobBoards from '@repo/jobs/service/job-boards';
import * as Pangram from '@repo/jobs/service/pangram';
import * as XPosts from '@repo/jobs/service/x-posts';
import * as LayaServer from '@repo/model/runtime/laya.server';
import * as ModelServer from '@repo/model/runtime/model.server';
import * as OpenAiServer from '@repo/model/runtime/openai.server';
import { AiBinding } from '@repo/model/service/ai-binding';
import type { WorkersAi } from '@repo/model/service/ai-binding';
import { LayaBinding } from '@repo/model/service/decision-binding';
import type { LayaTransport } from '@repo/model/service/decision-binding';
import * as ModelService from '@repo/model/service/model';
import * as Spend from '@repo/model/service/spend';
import { DatabaseDurableObject } from '@repo/sync/runtime/database.server';
import * as HibernationServer from '@repo/sync/runtime/hibernation.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import { SocketUpgrade } from '@repo/sync/service/socket-upgrade';
import { Clock, ConfigProvider, Context, Effect, Layer } from 'effect';
import { HttpRouter } from 'effect/http';

import * as DevModel from '@/dev-model';
import { identity } from '@/identity';
import * as Server from '@/server';
import { storageSpend } from '@/spend-ledger';
import type { Space } from '@/worker';

/**
 * The bindings of the API Worker, as `apps/api/wrangler.jsonc` and its
 * secrets name them. Each string is a setting that Effect `Config` reads.
 * `AI` is the Workers AI binding, which the model reads through `AiBinding`.
 */
export type Env = {
  readonly SPACE: DurableObjectNamespace<Space>;
  readonly AI?: WorkersAi;
  readonly LAYA?: DurableObjectNamespace<Container<Env>>;
  readonly PANGRAM_API_KEY?: string;
  readonly PANGRAM_API_URL?: string;
  readonly PANGRAM_BULK_API_URL?: string;
  readonly PANGRAM_BULK_MODEL?: string;
  readonly [setting: string]: unknown;
};

/** The RPC client's ping and the server's pong, as `RpcSerialization.layerJson` writes them. */
const ping = '{"_tag":"Ping"}';
const pong = '{"_tag":"Pong"}';

/**
 * In development, the earliest time of the next alarm, which a test sets
 * with `POST /dev/alarm`, so a job waits while the object sleeps. It lives in
 * storage, since the object forgets its memory when it sleeps.
 */
const alarmHoldKey = 'dev/alarm-not-before';

/** How many times this isolate built the object. `GET /dev/space` shows it, so a test sees that the object slept. */
let builds = 0;

/** The string bindings of the Worker, as the settings of Effect `Config`. */
function settingsOf(env: Env): globalThis.Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

function layaTransport(binding: Env['LAYA']): LayaTransport | null {
  if (!binding) {
    return null;
  }
  const container = getContainer(binding);
  return {
    fetch: (path, init) => {
      const headers = new Headers(init.headers);
      headers.delete('cf-container-target-port');
      return container.fetch(new Request(`http://laya${path}`, { ...init, headers }));
    },
  };
}

/**
 * The owner's space: the logic of the Durable Object that `worker.ts`
 * declares. It holds every table in its SQLite storage, the sync sockets on
 * the hibernation API, and one alarm, which runs the jobs.
 *
 * It builds the API once for each life of the object. The build runs the
 * migrations before the first request and the first alarm. The runtime
 * answers the RPC client's ping while the object sleeps, so a ping does not
 * wake it. After a sleep each open socket has no session in memory: a commit
 * closes it with code 1012, and its client connects again.
 */
export function openSpace(ctx: DurableObjectState, env: Env) {
  builds += 1;
  const build = builds;
  const development = env['NODE_ENV'] === 'development';
  ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(ping, pong));
  const sockets = HibernationServer.hibernationSockets(ctx);

  // The job alarm of the API, once the API is built. `committed` runs only
  // after a commit, so after the build.
  let jobAlarm: JobRunnerServer.JobAlarm['Service'] | undefined;
  const capture = Layer.effectDiscard(
    Effect.gen(function* () {
      jobAlarm = yield* JobRunnerServer.JobAlarm;
    }),
  );

  /** Sets the one alarm of the object to the next job or the next slot of a schedule. */
  const arm = Effect.gen(function* () {
    const next = jobAlarm ? yield* jobAlarm.nextAt : undefined;
    if (next === undefined) {
      return yield* Effect.promise(() => ctx.storage.deleteAlarm());
    }
    const hold = development
      ? yield* Effect.promise(() => ctx.storage.get<number>(alarmHoldKey))
      : 0;
    const now = yield* Clock.currentTimeMillis;
    yield* Effect.promise(() => ctx.storage.setAlarm(Math.max(next, hold ?? 0, now)));
  }).pipe(Effect.catchCause((cause) => Effect.logError('The alarm could not be set', cause)));

  const committed = Effect.andThen(sockets.closeAsleep, arm);
  const spendLedger = storageSpend(ctx.storage);
  let devModelOverride: ModelService.Model['Service'] | null = null;
  const spaceModelLayer = development
    ? Layer.effect(ModelService.Model)(
        Effect.map(ModelService.Model, (base): ModelService.Model['Service'] => ({
          get connected() {
            return (devModelOverride ?? base).connected;
          },
          ask: (request) => (devModelOverride ?? base).ask(request),
          chat: (request) => (devModelOverride ?? base).chat(request),
        })),
      ).pipe(Layer.provide(ModelServer.ModelLive))
    : ModelServer.ModelLive;

  const { handler } = HttpRouter.toWebHandler(
    Layer.provideMerge(
      capture,
      Server.spaceApi(DatabaseDurableObject(ctx.storage), {
        sessions: sockets.SessionsLive,
        committed,
      }),
    ).pipe(
      Layer.provide(identity),
      Layer.provide(
        Layer.mergeAll(
          GithubSource.GithubSourceLive,
          JobBoards.JobBoardsLive,
          ApplyGuide.CareersPagesLive,
          HackerNews.HackerNewsLive,
          XPosts.XPostsLive,
          Pangram.PangramLive,
        ),
      ),
      Layer.provide(
        Layer.provideMerge(spaceModelLayer, Layer.succeed(Spend.ModelSpend)(spendLedger)),
      ),
      Layer.provide(Layer.succeed(AiBinding)(env.AI ?? null)),
      Layer.provide(LayaServer.DecisionModelLive),
      Layer.provide(Layer.succeed(LayaBinding)(layaTransport(env.LAYA))),
      Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: settingsOf(env) }))),
    ),
    { disableLogger: true },
  );

  // The object builds the API at once, so the migrations run and the alarm
  // is set before the first request. Each request and the alarm wait for it.
  // The build runs outside `blockConcurrencyWhile`: inside it, the build
  // never ended on workerd, and the runtime reset the object after 30
  // seconds. A failed build resets the object, so the next request builds it
  // again.
  const ready = (async () => {
    try {
      const health = await handler(new Request('http://space/health'));
      if (!health.ok) {
        throw new Error(`The API did not start: ${health.status} ${await health.text()}`);
      }
      await Effect.runPromise(arm);
    } catch (error) {
      ctx.abort(`The API did not start: ${String(error)}`);
      throw error;
    }
  })();

  /** The routes that only development has, for the tests on the real runtime. */
  async function devRoute(request: Request): Promise<Response | undefined> {
    const url = new URL(request.url);
    if (url.pathname === '/dev/space' && request.method === 'GET') {
      return Response.json({
        build,
        open: ctx.getWebSockets().length,
        alarm: await ctx.storage.getAlarm(),
      });
    }
    if (url.pathname === '/dev/alarm' && request.method === 'POST') {
      const at =
        (await Effect.runPromise(Clock.currentTimeMillis)) +
        Number(url.searchParams.get('in') ?? '0');
      await ctx.storage.put(alarmHoldKey, at);
      await ctx.storage.setAlarm(at);
      return Response.json({ alarm: at });
    }
    if (url.pathname === '/dev/model' && request.method === 'POST') {
      const raw: unknown = await request.json().catch(() => null);
      const payload = raw && typeof raw === 'object' && !globalThis.Array.isArray(raw) ? raw : null;
      const rawBaseUrl = payload ? Reflect.get(payload, 'baseUrl') : undefined;
      const rawModel = payload ? Reflect.get(payload, 'model') : undefined;
      const baseUrl = typeof rawBaseUrl === 'string' ? rawBaseUrl.trim() : '';
      if (!baseUrl) {
        devModelOverride = null;
        return Response.json({ connected: false });
      }
      if (!DevModel.isLoopbackHttpUrl(baseUrl)) {
        return Response.json(
          { reason: '/dev/model accepts only loopback http(s) URLs.' },
          { status: 400 },
        );
      }
      const modelName =
        typeof rawModel === 'string' && rawModel.trim()
          ? rawModel.trim()
          : ModelService.openaiModel;
      devModelOverride = Spend.budgeted(
        OpenAiServer.openAiProviderOf({ baseUrl, model: modelName }),
        spendLedger,
      );
      return Response.json({ connected: devModelOverride.connected, baseUrl, model: modelName });
    }
    return undefined;
  }

  return {
    async fetch(request: Request): Promise<Response> {
      await ready;
      const dev = development ? await devRoute(request) : undefined;
      if (dev) {
        return dev;
      }
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return handler(request);
      }
      // The sync route runs until its socket closes, so the 101 goes out
      // when the route upgrades. A refusal, such as 403 or 500, goes out as
      // it is.
      const pair = new WebSocketPair();
      const upgraded = Promise.withResolvers<null>();
      const upgrade = (tags: ReadonlyArray<string>) =>
        Effect.suspend(() => {
          upgraded.resolve(null);
          return sockets.accept(pair[1], tags);
        });
      const refused = handler(request, Context.make(SocketUpgrade, upgrade));
      const first = await Promise.race([refused, upgraded.promise]);
      return first ?? new Response(null, { status: 101, webSocket: pair[0] });
    },
    message: (socket: WebSocket, data: string | ArrayBuffer) => sockets.message(socket, data),
    closed: (socket: WebSocket, code: number, reason: string) =>
      sockets.closed(socket, code, reason),
    /** Runs the due jobs, then sets the next alarm. It never throws, so the runtime does not retry it. */
    async alarm() {
      await ready;
      if (development) {
        await ctx.storage.delete(alarmHoldKey);
      }
      await Effect.runPromise(
        Effect.andThen(jobAlarm?.run ?? Effect.void, arm).pipe(
          Effect.catchCause((cause) => Effect.logError('The alarm failed', cause)),
        ),
      );
    },
  };
}
