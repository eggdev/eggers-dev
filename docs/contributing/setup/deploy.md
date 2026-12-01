# Deploy

How Eggers.dev runs in production, how a deploy ships, and the steps that
only the owner can take. Cloudflare runs all the code and holds all the data.
See [decision 0009](../decisions/0009-durable-object-sqlite.md).

## What runs where

| Part           | Cloudflare name           | Address                                                                         | Config                    |
| -------------- | ------------------------- | ------------------------------------------------------------------------------- | ------------------------- |
| Web Worker     | `eggers-dev`              | Route `eggers.dev/*`                                                            | `apps/app/wrangler.jsonc` |
| API Worker     | `eggers-dev-api`          | Routes `eggers.dev/sync*`, `eggers.dev/studio/chat*` and `eggers.dev/mcp*`      | `apps/api/wrangler.jsonc` |
| Durable Object | class `Space`, one object | Reached only through the API Worker. It holds every table in its SQLite storage | `apps/api/src/space.ts`   |
| Model          | Workers AI                | The binding `AI` of the API Worker, through AI Gateway `eggers-dev`             | `apps/api/wrangler.jsonc` |

- The web Worker is One's server build. It renders `/` on each request, and
  serves the studio's files. One merges `apps/app/wrangler.jsonc` into
  `apps/app/dist/worker/wrangler.json` when `WEB_DEPLOY=cloudflare`.
- The server render of `/` reads the API through the service binding `API`,
  to the `Internal` entrypoint of the API Worker. The API has no host name of
  its own. `Internal` serves only the paths under `/public/`, which need no
  actor, and refuses each other path. See
  [`read-public.ts`](../../../apps/app/lib/public-page/read-public.ts).
- The browser opens the sync socket on the page's own origin, at
  `eggers.dev/sync`, and posts to the Home chat at `eggers.dev/studio/chat`.
  The owner's agents reach the MCP endpoint at `eggers.dev/mcp`. The API
  Worker's routes are more specific than `eggers.dev/*`, so each one reaches
  the API.
- The API Worker sends each request to one Durable Object, the owner's space.
  It sets `x-visitor-address` from `CF-Connecting-IP`, and drops any value
  that the client sent. `Internal` passes the `x-visitor-address` that the web
  Worker read from its own `CF-Connecting-IP`. The public chat keys its limit
  for each visitor on it.
- The object holds the sync sockets on the WebSocket hibernation API. It
  sleeps after about 10 seconds with no request, while its sockets stay open,
  and the runtime answers each ping while it sleeps. A commit after it wakes
  closes each socket that slept with code 1012, and the client connects and
  pulls again from its last sync ID.
- One alarm runs the jobs: the next due job, or the next slot of a schedule,
  such as the daily pull of the job boards. The object sets it at start,
  after each commit and after each run. No cron runs.
- The web Worker runs with `ONE_BUFFERED_SSR=1`. A streamed render drops the
  native web styles from the head, and the public page then shifts when its
  script loads. See [client](../architecture/client.md).

## How a deploy ships

[`tools/cloudflare-deploy.ts`](../../../tools/cloudflare-deploy.ts) deploys
both Workers. Wrangler reads `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` from the environment, and the Deploy workflow passes
both from its secrets.

1. It checks that the API Worker holds each secret that its config requires,
   and the Claude secrets when `MODEL_PROVIDER` is `anthropic`.
2. It builds the web client as a Worker.
3. It deploys the API Worker and its Durable Object. Wrangler bundles the
   Worker, every package and each migration in one script. No image builds,
   and the machine needs no Docker.
4. It deploys the web Worker. The API goes first, so the new API Worker is
   live before the new client. A change that a new client and the old API
   cannot share is a one-way door. Ship the API half in one PR, and the
   client half in the next.

`deploy:` in `clutch.yaml` names this command and `https://eggers.dev`. The
[Deploy workflow](../../../.github/workflows/deploy.yml) runs it through
`bun tools/deploy.ts run` after each green CI run of a push to `main`, one
run at a time. A failed step fails the deploy. Actions is off on this
repository until step 8 of [the owner's setup](#the-owners-setup), so until
then the owner deploys by hand.

`bun tools/deploy.ts prove` then runs each journey with a `Production:` line
on `https://eggers.dev`, and once more on a failure. Each one only reads, and
holds no identity. `public-page-live` says `Production: yes`: `/` answers 200
with its native web styles. `stranger-reaches-the-studio` says
`Production: only`: the studio refuses a stranger. Only the live site has
Access, so `--all` leaves it out. See [rollback](../operations/rollback.md).

## Migrations

The object runs the migrations of each package when it builds the API,
before its first request or alarm. See [migrations](./migrations.md). A
deploy has no separate migration step: it restarts the object, and the next
request builds the API with the new code. One object is the only writer, so
no lock is needed.

A deploy can reach a client of the old build. A migration that the old
client cannot live with is a one-way door. Ship the API half first, as
[How a deploy ships](#how-a-deploy-ships) says.

## Backups

The object keeps point-in-time recovery of its SQLite storage for 30 days.
Nothing exports it yet: an export reads it through the API, and that route is
not built.

## Cloudflare Access

Access is the gate of the studio. The app has no sign-in screen. See
[a stranger reaches the studio](../architecture/stranger-reaches-the-studio.md).

| Access application  | Destinations                                             | Policy                                    |
| ------------------- | -------------------------------------------------------- | ----------------------------------------- |
| `Eggers.dev studio` | `eggers.dev/studio`, `eggers.dev/sync`, `eggers.dev/mcp` | Allow: the owner's email, and no one else |

- No application covers `eggers.dev/`, so the public page needs no sign-in.
  Its reads of the API go through the service binding, inside Cloudflare, so
  no Access application covers them.
- `eggers.dev/studio` covers each path under it, `/studio/chat` included.
- The API checks the token of Access on each socket and each call, with the
  three `ACCESS_` secrets below. It refuses a request with no valid token.
  A request through the service binding carries no token, so it reaches only
  the public routes. See
  [a stranger reaches the studio](../architecture/stranger-reaches-the-studio.md#rules-the-journey-holds).

## Secrets

Each value lives in 1Password, in the vault of the project. The repository
holds only the names.

| Name                    | Where it is set                       | What it is                                                                        |
| ----------------------- | ------------------------------------- | --------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | GitHub repository secret              | The deploy token. Only the Deploy workflow reads it                               |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub repository secret              | The account that holds both Workers                                               |
| `ACCESS_TEAM_DOMAIN`    | Secret of the Worker `eggers-dev-api` | The Access team domain, `<team>.cloudflareaccess.com`, with or without `https://` |
| `ACCESS_AUD`            | Secret of the Worker `eggers-dev-api` | The Application Audience (AUD) tag of `Eggers.dev studio`                         |
| `ACCESS_OWNER_EMAIL`    | Secret of the Worker `eggers-dev-api` | The one email that the studio application allows                                  |

The Durable Object reads the secrets and the variables of the API Worker
with Effect `Config`. The deploy token never reaches a runtime. See
[operator accounts](../operations/operator-accounts.md). The model needs no
secret: Workers AI answers through the binding `AI`. Only the optional
[Claude API](#optional-the-claude-api) adds two.

## Run the production build on your machine

Nothing here reaches Cloudflare, and no step needs Docker.

```sh
# Both Workers bundle, and Wrangler prints the size of each. Nothing uploads.
mise exec -- bun tools/cloudflare-deploy.ts --dry-run

# The web Worker, with the API Worker behind its service binding, at port 18787.
cd apps/app && WEB_DEPLOY=cloudflare mise exec -- bun run build:web
cd dist/worker && NODE_ENV=development API_IDENTITY=dev MODEL_PROVIDER=off mise exec -- bunx wrangler dev \
  -c wrangler.json -c ../../../api/wrangler.jsonc --port 18787 --persist-to "$(mktemp -d)" \
  --local --var SITE_ORIGIN:http://localhost:18787

# The production proof, against that Worker.
mise exec -- bun run journey --production http://localhost:18787
```

The local run has no Cloudflare Access, and the web Worker is the first
config, so it takes each path, the sync route included. It proves the render
and the read of the API through the binding, not the gate.
`public-page-live` must pass. `stranger-reaches-the-studio` fails on each
device with `/studio Expected: 302, Received: 200`, and that failure is the
expected one: with no Access in front, the studio opens. `API_IDENTITY=dev`
gives the local API the development actors in place of the Access check.
A `--var` reaches only the first config, the web Worker. The API Worker takes
`NODE_ENV`, `API_IDENTITY` and `MODEL_PROVIDER` from the environment, since
its config names secrets. `--local` keeps the binding `AI` from calling
Cloudflare, and `MODEL_PROVIDER=off` turns the model off.

## The owner's setup

Do these steps in order, once. Each one changes an outside account, so only
the owner does them. Store each value in 1Password as you make it.

1. **AI Gateway.** In the Cloudflare dashboard, open AI > AI Gateway and
   create the gateway `eggers-dev`. `AI_GATEWAY_ID` in
   `apps/api/wrangler.jsonc` names it, and each Workers AI call goes through
   it, so its logs show each call and its cost.
2. **Cost backstops.** Workers AI needs no key and no account of its own.
   Its free tier is 10,000 neurons a day. A public question costs about 250
   to 300 neurons, with the profile as its context. So the free tier covers
   roughly 30 to 40 public questions a day. That is an estimate. Check it
   against the gateway logs after the first week. Past the free tier, Workers
   Paid bills each 1,000 neurons. On the Free plan a call past it fails, and
   the chat says that the model is busy. The public chat still stops at 300
   questions a day, about 24 US dollars a month at most past the free tier.
   - In the gateway `eggers-dev`, turn on rate limiting: 120 requests in 10
     minutes, with a sliding window. That limit holds even when the code of
     the daily cap fails. It passes the busiest hour of the public chat and a
     burst of fit ratings after the daily pull. Raise it when the logs show
     ratings refused as busy.
3. **Optional: the Claude API.** Skip this step unless the model should be
   Claude. See [the Claude API](#optional-the-claude-api).
4. **Deploy token.** The repository already has `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID` from the earlier build. Check that the token has
   each permission below, or create a token with them and replace the secret.
   Save it as `Eggers.dev / CLOUDFLARE_API_TOKEN`.
   - Account: Workers Scripts Edit, Account Settings Read
   - Zone `eggers.dev`: Workers Routes Edit, Zone Read

   ```sh
   gh secret set CLOUDFLARE_API_TOKEN --repo eggdev/eggers-dev
   gh secret set CLOUDFLARE_ACCOUNT_ID --repo eggdev/eggers-dev
   ```

5. **Access.** In Zero Trust, open Access > Applications, and add the
   self-hosted application that [Cloudflare Access](#cloudflare-access)
   lists. The Allow policy's only rule is Include > Emails > the owner's
   email. Add no application for `eggers.dev/`. Save the team domain from
   Settings as `Eggers.dev / ACCESS_TEAM_DOMAIN`, the AUD tag of
   `Eggers.dev studio` as `Eggers.dev / ACCESS_AUD`, and the owner's email as
   `Eggers.dev / ACCESS_OWNER_EMAIL`.

6. **API secrets.** Set each secret of the API Worker. Wrangler creates the
   Worker on the first secret. Paste each value from 1Password at the
   prompt.

   ```sh
   cd apps/api
   mise exec -- bunx wrangler secret put ACCESS_TEAM_DOMAIN
   mise exec -- bunx wrangler secret put ACCESS_AUD
   mise exec -- bunx wrangler secret put ACCESS_OWNER_EMAIL
   ```

7. **First deploy, by hand.** Actions is off on this repository, so a merge
   deploys nothing. This step is the first deploy. Run it on the CI machine,
   from a clean clone at the commit to ship, such as the merge of the deploy
   PR. Paste each value from 1Password at its prompt.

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

   The route `eggers.dev/*` takes `eggers.dev` over from the live
   `eggers-site` at once. The public page stays empty until the owner fills
   the profile in the studio.

8. **Deploys from the workflow.** Turn on Actions for the repository, and
   point the Linux jobs at the CI machine, as
   [CI runners](./ci-runners.md#pick-the-machine) says. From then on, each
   green push to `main` deploys and proves itself, with the repository
   secrets of step 4.

## Optional: the Claude API

Workers AI is the default model. Claude Haiku is the second provider, which
one setting picks. See
[decision 0010](../decisions/0010-workers-ai-default-model.md).

1. **Anthropic.** Create an API key for the product. Save it as
   `Eggers.dev / ANTHROPIC_API_KEY`. Save the Anthropic address of the
   gateway as `Eggers.dev / ANTHROPIC_BASE_URL`:
   `https://gateway.ai.cloudflare.com/v1/<account ID>/eggers-dev/anthropic`.
2. **Spend limit.** In the Anthropic console, set a monthly spend limit on
   the workspace of the key: 150 US dollars. A question costs about 1.5
   cents. So 300 questions a day is 4.50 a day, or 135 a month, and the rest
   covers the studio.
3. **Secrets.** Set both secrets of the API Worker:

   ```sh
   cd apps/api
   mise exec -- bunx wrangler secret put ANTHROPIC_API_KEY
   mise exec -- bunx wrangler secret put ANTHROPIC_BASE_URL
   ```

4. **Switch.** In a PR, set `MODEL_PROVIDER` to `anthropic` in
   `apps/api/wrangler.jsonc`. The deploy then refuses to run without both
   secrets.

## Where the object lives

Cloudflare creates the Durable Object on its first request, in eastern North
America: `spaceLocation` in `apps/api/src/worker.ts` passes the hint `enam`.
The object then stays in that place for good. A later change of the hint
moves nothing, and no deploy moves the object.

## Only if you deployed the Container build

The build before decision 0009 ran the API in a Cloudflare Container, with
Postgres at Neon and the host name `api.eggers.dev`. If you deployed it,
delete five parts after the first deploy. They are its container
application, the secret `DATABASE_URL`, the Neon project, the custom domain
`api.eggers.dev` and the Access application `Eggers.dev public API`. In
either case, the empty class `Api` in `apps/api/src/worker.ts` can go later,
in one PR that adds the migration `{ "tag": "v3", "deleted_classes": ["Api"] }`.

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
  deploys the commit before it. To roll back faster, deploy the earlier
  commit by hand, from a clean clone, with
  `mise exec -- bun tools/cloudflare-deploy.ts`. A revert of the move to the
  Durable Object does not deploy: the earlier config has no class `Space`.
  Fix forward instead.
- **Only one Worker.** Roll a Worker back to its last version in the
  dashboard, or with Wrangler. Roll back the web Worker first: a new client
  of an old API may fail.

  ```sh
  cd apps/app && mise exec -- bunx wrangler rollback --name eggers-dev
  cd ../api && mise exec -- bunx wrangler rollback --name eggers-dev-api
  ```

  Cloudflare refuses a rollback of the API Worker across a migration of its
  Durable Object classes.

- Each rollback keeps the database as it is. Roll back the API only when no
  migration of the bad build changed a table that the old code reads.

- **Back to the earlier site.** In the dashboard, open Workers & Pages >
  `eggers-dev` > Settings > Domains & Routes, and delete the route
  `eggers.dev/*`. Every request then reaches `eggers-site` again. Delete the
  routes `eggers.dev/sync*`, `eggers.dev/studio/chat*` and `eggers.dev/mcp*`
  of `eggers-dev-api` too. A later deploy adds each route back, so stop the
  Deploy workflow first: disable it in the Actions tab.
