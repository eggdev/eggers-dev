# Server

How server code is written. All server code uses Effect 4. The API app,
`apps/api`, runs in one Cloudflare Durable Object, the owner's space. It
serves the sync protocol over one WebSocket. Its tests run the same layers on
Bun.

| Question                             | Answer                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Which language does server code use? | Effect, from the `effect` package, version 4.0.7                                                |
| How is a service declared?           | `Context.Service<Self, Shape>()('package/Name')`, in `service/`                                 |
| How is a service built?              | A Layer: `Layer.succeed(Tag)(value)` or `Layer.effect(Tag)(effect)`                             |
| Who selects each Layer?              | The composition root, `apps/api/src/main.ts`                                                    |
| Who runs an Effect?                  | Only an edge: `runtime/`, an app or a test                                                      |
| How does code fail?                  | With a tagged error, `Schema.TaggedError`                                                       |
| How does code read configuration?    | Effect `Config`, in `config/`                                                                   |
| Which database runs?                 | SQLite in the Durable Object, through Effect SQL and Drizzle. Tests run `bun:sqlite` in memory. |

## Services and Layers

A service is the interface of one area of the product. Its Live Layer uses the real
vendor, and its Test Layer uses a fake. Both satisfy the same service, so a
change of vendor is a new Layer and one line in the composition root. See
[generic platform](../../principles/generic-platform.md).

```ts
export class Actors extends Context.Service<
  Actors,
  { readonly fromHeaders: (headers: RequestHeaders) => Effect.Effect<Actor> }
>()('identity/Actors') {}
```

`packages/identity` shows the pattern. `service/actors.ts` declares the
service. `runtime/dev.server.ts` builds it from `config/dev.ts`, and
`testing/actor.ts` builds it for tests. The sync server asks it for the actor
of each socket and each call. A Layer that finds no session dies with
`SessionEnded`, from `packages/sync/types/session-ended.ts`. The sync server
then closes the socket with code 4401, at the upgrade and at each later call
on the open socket. Each other failure is a server fault.

## Services in a server change

A server change may use a service only if the service is transaction-safe.
Such a service reads and writes only the transaction that it is given, so a
rollback undoes all of its work.

- A transaction-safe service has `[transactionSafe]: true` in its shape. The
  mark is in `packages/sync/service/transaction-safe.ts`.
- The registry grants the mark. List the service key under `transactionSafe`
  of its package in
  [`primitives.yaml`](./primitives.yaml). `check-transaction-safe` rejects a
  marked service that the registry does not list. A grant is a new escape
  hatch, so agent review gives it an `owner` finding.
- `serverChange` accepts only marked services. A vendor service has no
  mark, so a server change that uses one fails the typecheck.
  `packages/sync/commands/server-change.server.test.ts` proves it.
- `SyncServer` needs the services of every server change, so the composition
  root must provide each one. A missing one fails the typecheck of the app.
- A vendor call goes in a job, which runs after the commit. See
  [jobs and the outbox](#jobs-and-the-outbox).
- A storage transaction of a Durable Object closes the input gate of the
  object. No other request or socket message reaches the object until the
  transaction ends. So a vendor call inside one would stop every request of
  the product while it waits.

Each server change also declares its access rule. See
[one door for each write](./authorization.md#one-door-for-each-write).

## Edges and errors

- Only an edge calls `Effect.runPromise`, `runSync`, `runFork` or their
  relatives. The `repo-effect/run-at-edges` lint rule enforces it.
- `service/` and `.server.ts` files in a `type:package` package never `throw`,
  use `async` or call `new Promise`. The `repo-effect/tagged-errors` rule
  enforces it.
- An error is a `Schema.TaggedError`. Handle one with `Effect.catchTag` or
  `Effect.matchEffect`.
- A server half refuses a transaction with `refuse(code, reason)` from its run
  context. The code must be one that its command declares, or a built-in one. The sync
  server rolls the database transaction back and tells the client the code and
  the reason. See [refusal codes](./contract.md#refusal-codes).

## Configuration

Effect `Config` reads each environment variable. A `Config` is an Effect, so a
Layer reads it when it builds. Use `Config.String`, `Config.Port`,
`Config.option` and `Config.withDefault`. Each package reads its own keys in
`config/`. See [environment variables](../setup/environment-variables.md).

## Database

| Part       | Where                                                     |
| ---------- | --------------------------------------------------------- |
| Service    | `Database` in `packages/sync/service/database.ts`         |
| Drivers    | `packages/sync/runtime/database.server.ts`                |
| Tables     | `repo/schema.ts` of each package                          |
| Queries    | `repo/` of each package                                   |
| Migrations | `repo/migrations/` of each package, run in order at start |

- Drizzle `1.0.0-rc.5` defines the tables and writes the queries. It runs
  through the Effect drivers `drizzle-orm/effect-sqlite-do` and
  `drizzle-orm/effect-sqlite-bun`.
- `DatabaseDurableObject` runs on the SQLite storage of the Durable Object.
  `DatabaseSqliteFile` in `packages/sync/runtime/database.bun.server.ts` runs
  the API under Bun on one SQLite file in `.data/`.
- `DatabaseTest` in `packages/sync/testing/database.ts` gives each test a
  `bun:sqlite` database in memory.
- No repo knows which driver runs. Each gives the same `Database` service.
  See [data storage](./data-storage.md) for the limits of SQLite.
- A repo maps each row to its public record. A record type comes from the
  contract, never from a table. A round-trip test proves the mapping.
- A write returns the row that the database holds. It ends with
  `.returning()` and `storedRow` from `packages/sync/service/stored-row.ts`.
  When no row comes back, it fails with `RowNotStored`. It never returns its
  input. The `no-made-up-rows` ratchet fails a new `?? row` in a repo.
- `apps/api/src/server.ts` runs each package's migrations before the server
  takes a request. See [migrations](../setup/migrations.md).

## Sync server

`SyncServer` in `packages/sync/runtime/server.server.ts` serves `SyncRpcs`
over a WebSocket at `/sync`. It uses `RpcServer.layerHttp` with the websocket
protocol, inside `HttpRouter.serve`, with `RpcSerialization.layerJson`.
`BunHttpServer.layer` gives the HTTP server, and `BunHttpServer.layerTest`
gives one for tests.

`SyncServer(serverChanges, contracts)` takes the server change of each command,
and the contracts that the app serves. It stops at start when a command of a
listed contract has no server change. `serverOf(packages)` gives both lists from
`apps/api/src/packages.ts`. Each package lists its server changes in
`runtime/server.server.ts`. The event log and the flow of a write are on the
[local-first sync page](./local-first-sync.md).

## The sync socket and sleep

The Durable Object sleeps after about 10 idle seconds, and its memory goes.
Its sockets stay open while it sleeps.

- The object accepts each socket on the WebSocket hibernation API.
  `hibernationSockets` in `packages/sync/runtime/hibernation.server.ts` gives
  the RPC server an Effect socket over it. The runtime calls
  `webSocketMessage` on the object, and the object puts the frame in the
  inbox of the socket.
- The request in the object has no upgrade of its own. The object puts its
  own upgrade in `SocketUpgrade`, from
  `packages/sync/service/socket-upgrade.ts`. The sync route calls it with the
  user ID of the actor, which tags the socket. Under Bun, `SocketUpgrade` is
  empty, and the route calls `request.upgrade`.
- The runtime answers the 5-second ping of the RPC client with a pong, through
  `setWebSocketAutoResponse`, and the object stays asleep. Without it, the
  object never sleeps.
- After a sleep, a socket is open with no inbox, no RPC client and no `Pull`
  stream. Its next message closes it with code 1012. After each commit,
  `closeAsleep` closes each such socket with 1012 too, since its client would
  miss the delta. The client connects again and pulls from its last sync ID.
  A push that was lost is sent again, and its transaction ID applies it once.
- `Sessions.end` finds the sockets of the user by their tag. So it closes
  them with code 4401, also while the object sleeps.
- No timer may run in the object, because a pending timer keeps it awake. The
  object builds the event log with `rereadEvery: 'never'`, and it runs its
  jobs on its alarm. See [the alarm](#the-alarm).

`packages/sync/runtime/hibernation.server.test.ts`,
`socket-upgrade.server.test.ts` and `no-timer.server.test.ts` hold this.

## The event log

`eventLog(contracts)` in `packages/sync/service/event-log.ts` is the door that every change passes before a client gets it. Each commit checks its changes against the contracts that the server serves. A change of a model that no contract declares stops the commit. An upsert whose data does not fit its record also stops it, and the error names the fields that do not fit. A delete checks only its model. A failed check dies inside the transaction, so no event is appended. `packages/sync/service/event-log.test.ts` tests each rule.

A commit first looks for its transaction ID, so a transaction that a client sends again applies once. `findTransaction` in `packages/sync/repo/events.ts` reads the log and `sync_transactions` in one statement. The trim moves the transaction ID of each event that it deletes to `sync_transactions`, so the proof outlives the event. Those rows are never dropped; see [the size of the log](./local-first-sync.md#the-size-of-the-log). `packages/sync/jobs/trim-log.test.ts` and `apps/api/src/trimmed-log.test.ts` hold this.

`settle` in `packages/sync/service/settle.ts` runs each transaction through its server change and the log. A failure of the database that passes runs the change again, up to 5 times, with a wait that grows from 20 ms. Such a failure is a serialization failure, a deadlock, a lock that is not free, or a connection that dropped. Any other failure runs the change once more, and a defect runs it once. `passingFailure` reads the reason of the `SqlError` through each layer. Drizzle wraps the `SqlError` of the driver in an Effect `Cause`. Each driver maps the errors of its engine to the same reasons, so the check names no code of an engine. A connection that drops in a database transaction often ends it as a defect, because its rollback fails too. So a defect that passes runs again as well. When the runs of a failure that passes are spent, the write is untried. The client keeps it and sends it again, and the server applies a transaction once. When the run of any other failure is spent, a database that answers makes the failure final. A database that does not answer leaves the write untried. `packages/sync/service/settle.test.ts` and `settle-errors.test.ts` hold this.

`Push` refuses a list of more than `transactionsPerPush` (100) transactions before it runs any of them. The client sends at most that many, so only a broken or hostile client meets the refusal. `apps/api/src/push-limit.test.ts` holds this.

The sync server keeps a queue of accepted sync IDs for the open `Pull` of each RPC client. After a `Push`, each accepted transaction goes into the queue of the same client. The feed of that `Pull` then sends an empty delta at that sync ID, once it sent each event before it. Only the sender gets it. Each `Pull` past sync ID 0 also ends its backlog with an empty delta at the head of the log. It sends it after the check for a trim, and only when the client is not there already. So a transaction accepted while no `Pull` of its client was open stops waiting at the next `Pull`.

`Load` asks the newest `Pull` of the same RPC client to load a group. A second `Pull` on one socket can start before the cleanup of the first one runs. The server does not wait for the cleanup of a pull that the client interrupts. So each `Pull` owns its entry in the map of `Load` queues and in the map of accepted sync IDs. Its cleanup removes only its own entries. `apps/api/src/second-pull.test.ts` holds this.

A load reads the snapshot of a group from `sync_records`, not the history of the log. The snapshot holds the last change of each live record, in pages by the record key. See [the protocol](./local-first-sync.md).

## One process

The server runs as one process over its database: the Durable Object, or the API under Bun over one SQLite file. `Wake` in `packages/sync/service/wake.ts` stays as a service, and its one layer, `WakeLocal`, sends nothing and hears nothing.

- After a commit, the event log wakes the reader of the organization. The reader reads the events after its mark from the log, in sync ID order. So a client gets each delta in order, and none is dropped.
- A new reader reads the head of the log first, and its mark starts there. A connection gets the reader only after that read, so the head that the connection reads next is at or after the mark. Its backlog sends each event up to its own head. The reader sends each event after the mark. So no event falls between the two. A reader whose head read fails leaves the process, each connection that waited for it fails, and its client connects again. `packages/sync/service/live-start.test.ts` holds this.
- `Sessions.end` closes the user's sockets.

`packages/sync/service/live.test.ts` shows that commits at once reach each connection in sync ID order, with no lost-wake warning.

## Jobs and the outbox

A job does slow or outside work after a commit, such as a vendor call or a
count over many rows. `packages/sync/service/jobs.ts` defines the parts.

| Part             | What it does                                                                                   |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| `job`            | Declares a job in the package contract: its name and the fields of its payload                 |
| `defineJob`      | Gives the code of a declared job: its `run`, with the payload type of the declaration          |
| `Outbox.enqueue` | Writes a job in the transaction it is given, so the job exists only if the transaction commits |
| `JobAlarm`       | Claims due jobs after the commit and runs them, on the alarm of the Durable Object             |
| `defineSchedule` | Asks for a job at each interval                                                                |

- `Outbox` is transaction-safe, so a server change may use it.
- A job may use any service, a vendor service too. It runs outside the
  transaction of the change that asked for it.
- The job ID makes a repeated request do nothing new. Choose an ID from the
  thing that the job is about, such as `notes/count:<note ID>`.
- A failed job runs again after 1 s, 2 s, 4 s and so on, up to five minutes.
  After five attempts it stays `failed`, with its error in `last_error`.
- The object is the one claimer, so a claim takes no row lock. A claimed job
  stays locked for five minutes in `locked_until`. A run that stops frees its
  jobs when the lock ends.
- `run` must be safe to repeat, because a job can run again after a failure.
- `context.commit` writes records as the system actor, keyed by the job ID.
  Each client of their sync groups gets a delta.
- Each package declares its jobs in its contract, and lists their code in the
  `jobs` of `runtime/server.server.ts`. `serverOf` gives the list to `JobRunner`,
  with the contracts.
- `JobAlarm` and `JobRunner` stop at start when a contract declares a job
  that no list lists. `packages/sync/runtime/job-runner.test.ts` and
  `job-alarm.test.ts` test it.
- Each interval of a schedule has one job ID, so two servers run it once.
  `sync/sweep-jobs` deletes done jobs after seven days, once an hour.
  `sync/trim-log` trims the event log once an hour, when
  `SYNC_LOG_KEEP_DAYS` is set. Without it, the job does nothing. See
  [the size of the log](./local-first-sync.md#the-size-of-the-log).
- `jobs/pull-boards` reads the job boards of the watched companies once a
  day. It calls the public APIs of Greenhouse, Lever and Ashby. See
  [the owner reviews jobs](./owner-reviews-jobs.md#the-pull).
- `jobs/rate`, `jobs/rate-new` and `jobs/check-model` rate jobs with the
  studio's model, and check whether it is connected. See
  [the owner reviews jobs](./owner-reviews-jobs.md#fit) and
  [the studio's model](./model.md).
- `serverPackage` refuses a schedule of a job that its contract does not
  declare, when the module loads.

`packages/notes/jobs/count-notes.ts` shows the pattern. `create-note.server.ts`
asks for it in its transaction, and the job commits the note count of the
space.

### The alarm

One Durable Object has one alarm. `JobAlarm` in
`packages/sync/runtime/job-runner.server.ts` runs the jobs on it, in place of
a cron and a tick.

- The object runs `run` in its `alarm`. It arms the alarm at `nextAt` in its
  constructor, after each commit, and at the end of each alarm.
- `nextAt` is the earliest of three times. They are the `run_at` of a
  pending job, the `locked_until` of a running job, and the start of the next
  interval of each schedule. A schedule that this life of the object has not
  asked for yet is due at once. So an interval that began while the object
  slept still runs.
- `run` asks for the scheduled jobs of the interval. Each interval has one
  job ID, so an interval runs once. Then it claims and runs one due job at a
  time, until none is due.
- One alarm has 15 minutes. So `run` stops claiming after 10 minutes, and a
  job that is still due makes `nextAt` now.
- `run` never fails, and it logs each failure. When `nextAt` cannot read the
  database, it gives a minute from now.
- `JobRunner` runs the jobs of a Bun server, as the tests run it. It claims
  due jobs every 500 ms.

`packages/sync/runtime/job-alarm.test.ts` holds this, on a `TestClock`.

## System writes, routes and webhooks

Code that is not a command writes through `commitAsSystem` in
`packages/sync/service/system-write.ts`. No person acts, so no access rule
runs. The `key` must be the same for each repeat of one outside event, so the
event log commits it once.

A package declares its HTTP routes in its contract, with `route` from
`packages/sync/contract/route.ts`. Its code is `defineRoute` in
`runtime/routes.server.ts`, and the `routes` of `runtime/server.server.ts` list the
code. `HttpRoutes` adds the list to the router of the server app, with the contracts. A route that fails
answers 500. `HttpRoutes` stops at start when a contract declares a route that
no list lists. `packages/sync/runtime/http-routes.server.test.ts` tests it.

A webhook follows four steps. `packages/notes/runtime/routes.server.ts` shows
them in the note import route.

1. Check the signature of the raw body through a service, such as
   `WebhookSignature`.
2. Decode the body with a schema. A body that does not decode gets 400.
3. Commit with `commitAsSystem`, keyed by the sender's event ID.
4. Ask for a job for slow or outside work, in the same transaction.

## Add a package with server code

1. Run `mise exec -- bun nx g @tools/generators:package <name>
   --sections=contract,commands,repo,runtime --record=<record>
   --group=<group>`. It declares the first record in the contract, and it
   writes `runtime/server.server.ts` with the migrations. `nx sync` then adds
   the package to each app's list.
2. Add a command with the `command` generator. It declares the command in the
   contract and registers the server change. See the
   [contract page](./contract.md#change-a-contract).
   Add a job with `mise exec -- bun nx g @tools/generators:job <name> <job>`.
   It registers the job in the package's `runtime/server.server.ts`.
3. Run `mise exec -- bun nx run @repo/<name>:db-generate` after each table
   change.
   Only drizzle-kit writes migrations.

## What to read when changing it

- `apps/api/src/main.ts` and `apps/api/src/server.ts`
- `packages/sync/service/event-log.ts` and `packages/sync/runtime/server.server.ts`
- `packages/sync/commands/server-change.server.ts`, which builds each server half
- [Contract](./contract.md)
- [Lint rules for Effect code](../setup/lint-rules.md#effect-code)
- [API errors](./api-errors.md)
