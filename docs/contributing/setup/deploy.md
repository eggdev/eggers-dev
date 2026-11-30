# Deploy

How Eggers.dev runs in production, how a deploy ships, and the steps that
only the owner can take. Cloudflare runs all the code, and Neon holds
Postgres. See [decision 0007](../decisions/0007-one-platform-runs-the-code.md).

## What runs where

| Part          | Cloudflare name           | Address                                    | Config                    |
| ------------- | ------------------------- | ------------------------------------------ | ------------------------- |
| Web Worker    | `eggers-dev`              | Route `eggers.dev/*`                       | `apps/app/wrangler.jsonc` |
| API Worker    | `eggers-dev-api`          | Route `eggers.dev/sync*`, `api.eggers.dev` | `apps/api/wrangler.jsonc` |
| API container | class `Api`, one instance | Reached only through the API Worker        | `apps/api/Dockerfile`     |
| Model gateway | AI Gateway `eggers-dev`   | `gateway.ai.cloudflare.com`                | `ANTHROPIC_BASE_URL`      |
| Postgres      | Neon project `eggers-dev` | A direct connection string                 | `DATABASE_URL`            |

- The web Worker is One's server build. It renders `/` on each request, and
  serves the studio's files. One merges `apps/app/wrangler.jsonc` into
  `apps/app/dist/worker/wrangler.json` when `WEB_DEPLOY=cloudflare`.
- The browser opens the sync socket on the page's own origin, at
  `eggers.dev/sync`. The API Worker's route is more specific than
  `eggers.dev/*`, so the socket reaches the API.
- The server render of `/` reads the API at `https://api.eggers.dev`, from
  `API_ORIGIN`. A Worker cannot `fetch()` a route of its own zone, but it can
  fetch a custom domain, so the API has one.
- The container runs inside a Durable Object, as Cloudflare requires. The API
  stores nothing in it. Postgres holds every record.
- The container sleeps after 10 minutes with no request. An hourly cron wakes
  it, so each schedule of the job runner runs, such as the daily pull of the
  job boards. A visit to a sleeping API waits 1 to 3 seconds.
- The web Worker runs with `ONE_BUFFERED_SSR=1`. A streamed render drops the
  native web styles from the head, and the public page then shifts when its
  script loads. See [client](../architecture/client.md).

## How a deploy ships

[`tools/cloudflare-deploy.ts`](../../../tools/cloudflare-deploy.ts) deploys
both Workers. Wrangler reads `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` from the environment, and the Deploy workflow passes
both from its secrets.

1. It builds the web client as a Worker.
2. It deploys the API Worker and its container. Wrangler builds the image
   from the repository root, for `linux/amd64`, which Cloudflare Containers
   runs. The install stage of `apps/api/Dockerfile` runs on the platform of
   the machine that builds, and the image stage runs no command. So an arm64
   machine, such as the self-hosted runner or a laptop, builds the amd64
   image with no emulator. The machine needs Docker.
3. It deploys the web Worker. The API goes first, so the new API Worker is
   live before the new client. The container rollout only starts then: for
   up to a minute, a new client can meet the old container. A change that a
   new client and the old API cannot share is a one-way door. Ship the API
   half in one PR, and the client half in the next.

`mise exec -- bun run journey --production <url>` proves a deployed site. It
runs each core journey, and each journey that says `Production: yes`.
`public-page-live` is one: `/` must answer 200 with its native web styles,
and the API must have answered for that. Such a journey only reads, and sets
no cookie, so it runs on the live site and against the dev servers alike.

## Migrations

The API runs the migrations of each package when it starts, before it takes
a request. See [migrations](./migrations.md). A deploy has no separate
migration step. A new container starts on the first request after the
rollout, migrates, then serves. Each package's run takes a Postgres advisory
lock, so the old container and the new one never both apply a migration.

The old container serves for up to a minute while the new one starts. A
migration that the old code cannot live with is a one-way door: ship it with
every process stopped, as
[server](../architecture/server.md#more-than-one-process) says.

## Secrets

Each value lives in 1Password, in the vault of the project. The repository
holds only the names.

| Name                    | Where it is set                       | What it is                                                      |
| ----------------------- | ------------------------------------- | --------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | GitHub repository secret              | The deploy token. Only the Deploy workflow reads it             |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub repository secret              | The account that holds both Workers                             |
| `DATABASE_URL`          | Secret of the Worker `eggers-dev-api` | The direct connection string of the Neon database               |
| `ANTHROPIC_API_KEY`     | Secret of the Worker `eggers-dev-api` | The key of the Claude API                                       |
| `ANTHROPIC_BASE_URL`    | Secret of the Worker `eggers-dev-api` | The AI Gateway address for Anthropic, with the gateway ID in it |

The API Worker hands its secrets to the container as environment variables.
The deploy token never reaches a runtime. See
[operator accounts](../operations/operator-accounts.md).

## Run the production build on your machine

You need Docker. Nothing here reaches Cloudflare.

```sh
# Both Workers bundle, and the API image builds for linux/amd64. Nothing uploads.
mise exec -- bun tools/cloudflare-deploy.ts --dry-run

# The API image for this machine, on PGlite, at port 14000.
docker build -f apps/api/Dockerfile -t eggers-dev-api:local .
docker run --rm -e NODE_ENV=development -e PGLITE_DIR=/tmp/pglite -p 14000:4000 eggers-dev-api:local

# The web Worker against that API, at port 18787.
cd apps/app && WEB_DEPLOY=cloudflare mise exec -- bun run build:web
cd dist/worker && mise exec -- bunx wrangler dev -c wrangler.json --port 18787 \
  --var API_ORIGIN:http://127.0.0.1:14000 --var SITE_ORIGIN:http://localhost:18787

# The production proof, against that Worker.
mise exec -- bun run journey --production http://localhost:18787
```

The local run has no Cloudflare Access and no sync route, so it proves the
render and the read of the API, not the gate.

## The owner's setup

Do these steps in order, once. Each one changes an outside account, so only
the owner does them. Store each value in 1Password as you make it.

1. **Neon.** Create the project `eggers-dev` with a database `eggers_dev`.
   Copy the direct connection string, the one without `-pooler` in its host.
   The API listens for `pg_notify` signals, which a pooled connection drops.
   Save it in 1Password as `Eggers.dev / DATABASE_URL`.
2. **Anthropic.** Create an API key for the product. Save it as
   `Eggers.dev / ANTHROPIC_API_KEY`.
3. **AI Gateway.** In the Cloudflare dashboard, open AI > AI Gateway and
   create the gateway `eggers-dev`. Save its Anthropic address as
   `Eggers.dev / ANTHROPIC_BASE_URL`:
   `https://gateway.ai.cloudflare.com/v1/<account ID>/eggers-dev/anthropic`.
4. **Deploy token.** The repository already has `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID` from the earlier build. Check that the token has
   each permission below, or create a token with them and replace the secret.
   Save it as `Eggers.dev / CLOUDFLARE_API_TOKEN`.
   - Account: Workers Scripts Edit, Containers Edit, Account Settings Read
   - Zone `eggers.dev`: Workers Routes Edit, DNS Edit, Zone Read

   ```sh
   gh secret set CLOUDFLARE_API_TOKEN --repo eggdev/eggers-dev
   gh secret set CLOUDFLARE_ACCOUNT_ID --repo eggdev/eggers-dev
   ```

5. **API secrets.** Set each secret of the API Worker. Wrangler creates the
   Worker on the first secret. Paste each value from 1Password at the
   prompt.

   ```sh
   cd apps/api
   mise exec -- bunx wrangler secret put DATABASE_URL
   mise exec -- bunx wrangler secret put ANTHROPIC_API_KEY
   mise exec -- bunx wrangler secret put ANTHROPIC_BASE_URL
   ```

## The earlier build

The earlier build of Eggers.dev still runs in the same account. The Worker
`eggers-site` holds `eggers.dev` as a custom domain, and the Worker
`eggers-studio` holds `studio.eggers.dev`, with its container and the R2
buckets `eggers-studio-data` and `eggers-site-content`.

- A route runs in front of a custom domain on the same host name. So once
  the web Worker deploys, its route `eggers.dev/*` takes every request, and
  `eggers-site` gets none. The custom domain of `eggers-site` keeps the DNS
  record of `eggers.dev`, which the route needs.
- The deploy leaves `eggers-site`, `eggers-studio`, `studio.eggers.dev` and
  both R2 buckets as they are. Deleting them is the owner's call. Before you
  delete `eggers-site`, add a proxied `AAAA` record for `eggers.dev` that
  points to `100::`, or the route has no host name to run on.

## Rollback

See [rollback](../operations/rollback.md) for how to choose a path.

- **Back to the last good build.** Revert the PR, and the Deploy workflow
  deploys the commit before it. That redeploy is the rollback of the API: it
  builds the earlier image and rolls the container out again. To roll back
  faster, deploy the earlier commit by hand, from a clean clone, with
  `mise exec -- bun tools/cloudflare-deploy.ts`.
- **Only the web client.** Roll the web Worker back to its last version in the
  dashboard, or with Wrangler:

  ```sh
  cd apps/app && mise exec -- bunx wrangler rollback --name eggers-dev
  ```

  `wrangler rollback --name eggers-dev-api` rolls back only the code of the API
  Worker. The container keeps its image, so it is no rollback of the API.

- Each rollback keeps the database as it is. Roll back the API only when no
  migration of the bad build changed a table that the old code reads.

- **Back to the earlier site.** In the dashboard, open Workers & Pages >
  `eggers-dev` > Settings > Domains & Routes, and delete the route
  `eggers.dev/*`. Every request then reaches `eggers-site` again. Delete the
  route `eggers.dev/sync*` of `eggers-dev-api` too. A later deploy adds both
  routes back, so stop the Deploy workflow first: disable it in the Actions
  tab.
