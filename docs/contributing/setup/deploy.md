# Deploy

How Eggers.dev runs in production, how a deploy ships, and the steps that
only the owner can take. Cloudflare runs all the code, and Neon holds
Postgres. See [decision 0007](../decisions/0007-one-platform-runs-the-code.md).

## What runs where

| Part          | Cloudflare name           | Address                                                                   | Config                    |
| ------------- | ------------------------- | ------------------------------------------------------------------------- | ------------------------- |
| Web Worker    | `eggers-dev`              | Route `eggers.dev/*`                                                      | `apps/app/wrangler.jsonc` |
| API Worker    | `eggers-dev-api`          | Routes `eggers.dev/sync*` and `eggers.dev/studio/chat*`, `api.eggers.dev` | `apps/api/wrangler.jsonc` |
| API container | class `Api`, one instance | Reached only through the API Worker                                       | `apps/api/Dockerfile`     |
| Model gateway | AI Gateway `eggers-dev`   | `gateway.ai.cloudflare.com`                                               | `ANTHROPIC_BASE_URL`      |
| Postgres      | Neon project `eggers-dev` | A direct connection string                                                | `DATABASE_URL`            |

- The web Worker is One's server build. It renders `/` on each request, and
  serves the studio's files. One merges `apps/app/wrangler.jsonc` into
  `apps/app/dist/worker/wrangler.json` when `WEB_DEPLOY=cloudflare`.
- The browser opens the sync socket on the page's own origin, at
  `eggers.dev/sync`, and posts to the Home chat at `eggers.dev/studio/chat`.
  The API Worker's routes are more specific than `eggers.dev/*`, so both
  reach the API.
- The API Worker sets `x-visitor-address` on each request to the container,
  from `CF-Connecting-IP`, and drops any value that the client sent. The
  public chat keys its limit for each visitor on it. A request of the web
  Worker to `api.eggers.dev` stays in the zone, so it keeps the visitor's
  address.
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

`deploy:` in `clutch.yaml` names this command and `https://eggers.dev`. The
[Deploy workflow](../../../.github/workflows/deploy.yml) runs it through
`bun tools/deploy.ts run` after each green CI run of a push to `main`, one
run at a time. A failed step fails the deploy.

`bun tools/deploy.ts prove` then runs each journey with a `Production:` line
on `https://eggers.dev`, and once more on a failure. Each one only reads, and
holds no identity. `public-page-live` says `Production: yes`: `/` answers 200
with its native web styles. `stranger-reaches-the-studio` says
`Production: only`: the studio refuses a stranger. Only the live site has
Access, so `--all` leaves it out. See [rollback](../operations/rollback.md).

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

## Cloudflare Access

Access is the gate of the studio. The app has no sign-in screen. See
[a stranger reaches the studio](../architecture/stranger-reaches-the-studio.md).

| Access application      | Destinations                                                                                            | Policy                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `Eggers.dev studio`     | `eggers.dev/studio`, `eggers.dev/sync`, `api.eggers.dev`                                                | Allow: the owner's email, and no one else |
| `Eggers.dev public API` | `api.eggers.dev/public/profile`, `/public/bank`, `/public/chat`, `/public/chat/status` on the same host | Bypass: everyone                          |

- No application covers `eggers.dev/`, so the public page needs no sign-in.
- The more specific path wins, so the public page's calls to the API pass.
  They are the profile, the bank, the chat and the status of the chat. None
  writes, and the chat answers within its own daily and per-visitor limits.
  `public-reads-pass-access` proves the reads on the live site.
- `eggers.dev/studio` covers each path under it, `/studio/chat` included.
- The API checks the token of Access on each socket and each call, with the
  three `ACCESS_` secrets below. See
  [a stranger reaches the studio](../architecture/stranger-reaches-the-studio.md#rules-the-journey-holds).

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
| `ACCESS_TEAM_DOMAIN`    | Secret of the Worker `eggers-dev-api` | The Access team domain, `https://<team>.cloudflareaccess.com`   |
| `ACCESS_AUD`            | Secret of the Worker `eggers-dev-api` | The Application Audience (AUD) tag of `Eggers.dev studio`       |
| `ACCESS_OWNER_EMAIL`    | Secret of the Worker `eggers-dev-api` | The one email that the studio application allows                |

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
docker run --rm -e API_IDENTITY=dev -e PGLITE_DIR=/tmp/pglite -p 14000:4000 eggers-dev-api:local

# The web Worker against that API, at port 18787.
cd apps/app && WEB_DEPLOY=cloudflare mise exec -- bun run build:web
cd dist/worker && mise exec -- bunx wrangler dev -c wrangler.json --port 18787 \
  --var API_ORIGIN:http://127.0.0.1:14000 --var SITE_ORIGIN:http://localhost:18787

# The production proof, against that Worker.
mise exec -- bun run journey --production http://localhost:18787
```

The local run has no Cloudflare Access and no sync route, so it proves the
render and the read of the API, not the gate. `public-page-live` must pass.
`stranger-reaches-the-studio` fails on each device with
`/studio Expected: 302, Received: 200`, and that failure is the expected one:
with no Access in front, the studio opens. `API_IDENTITY=dev` gives the
local container the development actors in place of the Access check.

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
4. **Cost backstops.** The public chat stops at 300 questions a day. These
   two limits hold even when that code fails. A question costs about 1.5
   cents, but that is an estimate. Check it against the Anthropic usage page
   after the first week, and move both values with it.
   - In the Anthropic console, set a monthly spend limit on the workspace of
     the key: 150 US dollars. 300 questions a day at 1.5 cents is 4.50 a day,
     or 135 a month, and the rest covers the studio.
   - In the gateway `eggers-dev`, turn on rate limiting: 120 requests in 10
     minutes, with a sliding window. That passes the busiest hour of the
     public chat and a burst of fit ratings after the daily pull. Raise it
     when the logs show ratings refused with 429.
5. **Deploy token.** The repository already has `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID` from the earlier build. Check that the token has
   each permission below, or create a token with them and replace the secret.
   Save it as `Eggers.dev / CLOUDFLARE_API_TOKEN`.
   - Account: Workers Scripts Edit, Containers Edit, Account Settings Read
   - Zone `eggers.dev`: Workers Routes Edit, DNS Edit, Zone Read

   ```sh
   gh secret set CLOUDFLARE_API_TOKEN --repo eggdev/eggers-dev
   gh secret set CLOUDFLARE_ACCOUNT_ID --repo eggdev/eggers-dev
   ```

6. **Access.** In Zero Trust, open Access > Applications, and add the two
   self-hosted applications that [Cloudflare Access](#cloudflare-access)
   lists. The Allow policy's only rule is Include > Emails > the owner's
   email. The Bypass policy's rule is Include > Everyone. Add no application
   for `eggers.dev/`. Save the team domain from Settings
   as `Eggers.dev / ACCESS_TEAM_DOMAIN`, the AUD tag of `Eggers.dev studio`
   as `Eggers.dev / ACCESS_AUD`, and the owner's email as
   `Eggers.dev / ACCESS_OWNER_EMAIL`.

7. **API secrets.** Set each secret of the API Worker. Wrangler creates the
   Worker on the first secret. Paste each value from 1Password at the
   prompt.

   ```sh
   cd apps/api
   mise exec -- bunx wrangler secret put DATABASE_URL
   mise exec -- bunx wrangler secret put ANTHROPIC_API_KEY
   mise exec -- bunx wrangler secret put ANTHROPIC_BASE_URL
   mise exec -- bunx wrangler secret put ACCESS_TEAM_DOMAIN
   mise exec -- bunx wrangler secret put ACCESS_AUD
   mise exec -- bunx wrangler secret put ACCESS_OWNER_EMAIL
   ```

8. **First deploy, by hand.** Run it on the CI machine, from a clean clone
   at the commit to ship, such as the merge of the deploy PR. This deploy is
   the cutover from the earlier build below. Paste each value from 1Password
   at its prompt.

   ```sh
   git clone https://github.com/eggdev/eggers-dev.git && cd eggers-dev
   git checkout <commit>
   mise trust && mise install && mise exec -- bun install --frozen-lockfile
   read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
   read -rs CLOUDFLARE_ACCOUNT_ID && export CLOUDFLARE_ACCOUNT_ID
   mise exec -- bun tools/cloudflare-deploy.ts
   mise exec -- bunx playwright install chromium
   mise exec -- bun run journey --production https://eggers.dev
   ```

   The last command is the proof that the Deploy workflow runs. Check by hand
   too. Open `https://eggers.dev` in a private window and see the public page
   with no sign-in. Open `https://eggers.dev/studio` and see the sign-in of
   Access. Sign in as the owner, and see the studio connect.

9. **Deploys from the workflow.** Turn on Actions for the repository, and
   point the Linux jobs at the CI machine, as
   [CI runners](./ci-runners.md#pick-the-machine) says. From then on, each
   green push to `main` deploys and proves itself, with the repository
   secrets of step 5.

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
  routes `eggers.dev/sync*` and `eggers.dev/studio/chat*` of
  `eggers-dev-api` too. A later deploy adds each route back, so stop the Deploy workflow first: disable it in the Actions
  tab.
