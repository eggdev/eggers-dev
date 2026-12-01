# Spike: the API in a Durable Object with SQLite

A throwaway proof for decision 0009 and the plan in `.clutch/issues/CL-151.md`.
It lives only on the branch `spike/do-sqlite`. Nothing here ships.

## What runs

From the repository root:

```sh
# The repo layer on bun:sqlite: the same schema, repo and migrator as the object.
mise exec -- bun test ./spikes/do-sqlite/test/repo.test.ts

# The Worker and the Durable Object on workerd, through `wrangler dev`.
# It takes about 45 seconds: the object must sleep twice.
mise exec -- bun test ./spikes/do-sqlite/test/worker.test.ts
```

From `spikes/do-sqlite`:

```sh
# The dev command, as portless starts it.
PORT=8791 HOST=127.0.0.1 SYNC_ORIGINS=http://clutch.localhost:1355 mise exec -- bun dev.ts

# A web Worker that reads the API through a service binding.
../../node_modules/.bin/wrangler dev -c web/wrangler.jsonc -c wrangler.jsonc --port 8798
curl http://127.0.0.1:8798/

# The limit of 100 bound parameters: 50 rows pass, 51 fail.
../../node_modules/.bin/wrangler dev --port 8799
curl -X POST 'http://127.0.0.1:8799/limits?rows=50'
curl -X POST 'http://127.0.0.1:8799/limits?rows=51'

# A streamed response leaves the object line by line.
curl -N http://127.0.0.1:8799/public/stream

# drizzle-kit writes and checks the SQLite migration.
mise exec -- bunx drizzle-kit check
```

## The files

| File                  | What it shows                                                                   |
| --------------------- | ------------------------------------------------------------------------------- |
| `src/schema.ts`       | `jsonb` and `text[]` as JSON text, on `drizzle-orm/sqlite-core`                 |
| `src/database.ts`     | One `DrizzleDatabase` type and one migrator for both drivers                    |
| `src/migrations.ts`   | A migration imported as text, since a Worker has no file system                 |
| `src/repo.ts`         | A transaction with a rollback, `json_each` for the groups, the chat cap         |
| `src/hibernation.ts`  | An Effect `Socket` over `acceptWebSocket`, and the close of a socket that slept |
| `src/app.ts`          | The Effect HTTP routes and the repo's `SyncRpcs` server, with the upgrade seam  |
| `src/space.ts`        | The Durable Object: web handler, upgrade, hibernation events, alarm, settings   |
| `src/worker.ts`       | The API Worker: the public routes and the entrypoint of the service binding     |
| `dev.ts`              | `PORT`, `HOST` and `SYNC_ORIGINS` as `wrangler dev` flags                       |
| `test/repo.test.ts`   | The unit test strategy: `bun test` on `bun:sqlite`                              |
| `test/worker.test.ts` | The integration strategy: `bun test` over `wrangler dev`                        |

## What it does not do

It is not the product's API. It has its own small handlers for `Push` and
`Pull`, no Access check, and no job runner: the alarm commits one note. It ran
on no Cloudflare account. The dev command did not run behind portless.
