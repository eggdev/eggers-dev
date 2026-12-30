import * as Access from '@repo/access/service/access';
import type { ServicesOf } from '@repo/sync/commands/server-change.server';
import { HttpRoutes } from '@repo/sync/runtime/http-routes.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import { syncSchedules } from '@repo/sync/runtime/jobs.server';
import { migrateSync } from '@repo/sync/runtime/migrate.server';
import { SyncServer } from '@repo/sync/runtime/server.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog from '@repo/sync/service/event-log';
import * as Jobs from '@repo/sync/service/jobs';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import type { RouteServicesOf } from '@repo/sync/service/routes';
import * as ServerPackageServer from '@repo/sync/service/server-package.server';
import * as Sessions2 from '@repo/sync/service/sessions';
import type { Sessions } from '@repo/sync/service/sessions';
import type { Wake } from '@repo/sync/service/wake';
import { Effect, Layer } from 'effect';
import { HttpRouter, HttpServerResponse } from 'effect/http';
import { RpcSerialization } from 'effect/rpc';

import { McpRoute } from '@/mcp/route';
import { packages } from '@/packages';
import * as Version from '@/version';

const { contracts, serverChanges, jobs, schedules, routes, migrations } =
  ServerPackageServer.serverOf(packages);

/** The schedules of the sync engine and the packages. */
const allSchedules = [...syncSchedules, ...schedules];

/** The services of every job and every scheduled job, so the job runner fits each package. */
type JobServices =
  | JobServicesOf<typeof jobs>
  | JobServicesOf<(typeof allSchedules)[number]['job'][]>;

/** Runs the migrations of the sync engine, then of each package, before the server takes a request. */
const migrated = Layer.effectDiscard(
  Effect.gen(function* () {
    const db = yield* Database2.Database;
    for (const migrate of [migrateSync, ...migrations]) {
      yield* migrate(db);
    }
  }),
);

const answerVersion = () => {
  const payload = Version.apiVersionPayload(process.env['BUILD_SHA']);
  return Effect.succeed(
    HttpServerResponse.jsonUnsafe(payload, {
      status: 200,
      headers: { 'cache-control': 'no-store', 'x-eggers-revision': payload.revision },
    }),
  );
};

/** `GET /health` answers 200, and `/version` + `/public/version` report the non-secret build SHA. */
const health = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* HttpRouter.HttpRouter;
    yield* router.add('GET', '/health', () => Effect.succeed(HttpServerResponse.text('ok')));
    yield* router.add('GET', '/version', answerVersion);
    yield* router.add('GET', '/public/version', answerVersion);
  }),
);

/** The HTTP routes of the API: the sync socket, the routes of the packages, MCP and `/health`. */
const httpRoutes = Layer.mergeAll(
  // The services of every server change, so a change of any package fits
  // without a common supertype among them.
  SyncServer<ServicesOf<typeof serverChanges>>(serverChanges, contracts),
  HttpRoutes<RouteServicesOf<typeof routes>>(routes, contracts),
  McpRoute<ServicesOf<typeof serverChanges>>(serverChanges),
  health,
);

/**
 * The API as one Bun process, on the HTTP server that the caller provides,
 * as the tests run it. It leaves out the database driver, the actors and the
 * services of the routes; a test provides them. Access names the sync groups
 * that each actor may load. The job runner runs the jobs that the outbox
 * holds on a tick, and asks for the jobs of each schedule of the sync engine
 * and the packages. The driver also gives the wake of the event log and the
 * sessions.
 * @internal
 */
export function api<E, R>(database: Layer.Layer<Database2.Database | Wake, E, R>) {
  return HttpRouter.serve(httpRoutes).pipe(
    Layer.provide(RpcSerialization.layerJson),
    Layer.provideMerge(JobRunnerServer.JobRunner<JobServices>(jobs, allSchedules, contracts)),
    Layer.provide(EventLog.eventLog(contracts)),
    Layer.provide(Jobs.OutboxLive),
    Layer.provide(Access.SyncGroupsFromAccess),
    // The app keeps `Sessions`, so a sign-out can end a user's sockets.
    Layer.provideMerge(Sessions2.SessionsLive),
    // One wake for the event log and the sessions.
    Layer.provide(Layer.provideMerge(migrated, database)),
  );
}

/**
 * The API in the Durable Object of `space.ts`: the routes with no HTTP server,
 * for `HttpRouter.toWebHandler`. No timer runs, since a pending timer keeps
 * the object awake. So the event log rereads nothing on its own, and the
 * alarm runs the jobs in place of the tick: the object calls `JobAlarm`,
 * which this layer gives. `sessions` ends the sockets of a user on the
 * hibernation API, and `committed` runs after each commit that appended.
 */
export function spaceApi<E, R>(
  database: Layer.Layer<Database2.Database | Wake, E, R>,
  host: { readonly sessions: Layer.Layer<Sessions>; readonly committed: Effect.Effect<void> },
) {
  return httpRoutes.pipe(
    Layer.provide(RpcSerialization.layerJson),
    Layer.provideMerge(JobRunnerServer.jobAlarm<JobServices>(jobs, allSchedules, contracts)),
    Layer.provide(
      EventLog.eventLog(contracts, { rereadEvery: 'never', committed: host.committed }),
    ),
    Layer.provide(Jobs.OutboxLive),
    Layer.provide(Access.SyncGroupsFromAccess),
    Layer.provideMerge(host.sessions),
    Layer.provide(Layer.provideMerge(migrated, database)),
  );
}
