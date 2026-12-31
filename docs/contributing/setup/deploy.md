# Deploy

How Eggers.dev runs in production, how a deploy ships, and the steps that
only the owner can take. Cloudflare runs all the code and holds all the data.
See [decision 0009](../decisions/0009-durable-object-sqlite.md).

## What runs where

| Part           | Cloudflare name            | Address                                                                         | Config                     |
| -------------- | -------------------------- | ------------------------------------------------------------------------------- | -------------------------- |
| Web Worker     | `eggers-dev`               | Route `eggers.dev/*`                                                            | `apps/app/wrangler.jsonc`  |
| API Worker     | `eggers-dev-api`           | Routes `/sync*`, `/studio/chat*` and `/studio/boards/*` on eggers.dev           | `apps/api/wrangler.jsonc`  |
| Durable Object | class `Space`, one object  | Reached only through the API Worker. It holds every table in its SQLite storage | `apps/api/src/space.ts`    |
| Container      | class `Laya`, `standard-1` | Offline Laya (`multilingual`) classifier (`sleepAfter: '2m'`, no internet)      | `apps/api/laya/Dockerfile` |
| Model          | Workers AI                 | The binding `AI` of the API Worker, through AI Gateway `eggers-dev`             | `apps/api/wrangler.jsonc`  |

- The web Worker is One's server build. It renders `/` on each request, and
  serves the studio's files. One merges `apps/app/wrangler.jsonc` into
  `apps/app/dist/worker/wrangler.json` when `WEB_DEPLOY=cloudflare`.
- The server render of `/` reads the API through the service binding `API`,
  to the `Internal` entrypoint of the API Worker. The API has no host name of
  its own. `Internal` serves only the paths under `/public/`, which need no
  actor, and refuses each other path. See
  [`read-public.ts`](../../../apps/web/lib/public-page/read-public.ts).
- The browser opens the sync socket on the page's own origin, at
  `eggers.dev/sync`, posts to the Home chat at `eggers.dev/studio/chat`, and reads company openings
  at `eggers.dev/studio/boards/openings`.
  The API Worker's routes are more specific than `eggers.dev/*`, so each one reaches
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
  such as the hourly pull of the job boards. The object sets it at start,
  after each commit and after each run. No cron runs.
- The web Worker runs with `ONE_BUFFERED_SSR=1`. A streamed render drops the
  native web styles from the head, and the public page then shifts when its
  script loads. See [client](../architecture/client.md).

## How a deploy ships

[`tools/cloudflare-deploy.ts`](../../../tools/cloudflare-deploy.ts) deploys
both Workers. Wrangler reads `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` from the environment, and the Deploy workflow passes
both from its secrets (`CLOUDFLARE_API_TOKEN` requires `Account: Containers Edit`
alongside Workers and Access deploy scopes to push the `Laya` container image).

1. It checks that the API Worker holds each secret that its config requires,
   and the Claude secrets when `MODEL_PROVIDER` is `anthropic`.
2. It builds the web client as a Worker.
3. It deploys the API Worker, its `Space` Durable Object (`v2`), and the offline
   `Laya` container (`v3`, built from `apps/api/laya/Dockerfile` via Docker).
4. It deploys the web Worker. The API goes first, so the new API Worker is
   live before the new client. A change that a new client and the old API
   cannot share is a one-way door. Ship the API half in one PR, and the
   client half in the next.

`deploy:` in `clutch.yaml` names this command and `https://eggers.dev`. The
[Deploy workflow](../../../.github/workflows/deploy.yml) runs it through
`bun tools/cloudflare-deploy.ts` after each green CI run of a push to `main`, one
run at a time. A failed step fails the deploy. Actions is off on this
repository until step 8 of [the owner's setup](#the-owners-setup), so until
then the owner deploys by hand.

`bun tools/journeys/run.ts --production https://eggers.dev` then runs each journey with a `Production:` line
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

| Access application       | Destinations                           | Policy                                                                     |
| ------------------------ | -------------------------------------- | -------------------------------------------------------------------------- |
| `Eggers.dev studio`      | `eggers.dev/studio`, `eggers.dev/sync` | Allow: the owner's email, and no one else                                  |
| `Eggers.dev agent stats` | `eggers.dev/studio/agent-stats`        | Service Auth: the service token `eggers.dev agent stats`, and nothing else |
| `Eggers.dev bank import` | `eggers.dev/studio/bank-import`        | Service Auth: the service token `eggers.dev bank import`, and nothing else |
| `Eggers.dev mcp`         | `eggers.dev/studio/mcp`                | Service Auth: the service token `eggers.dev mcp`, and nothing else         |

- No application covers `eggers.dev/`, so the public page needs no sign-in.
  Its reads of the API go through the service binding, inside Cloudflare, so
  no Access application covers them.
- `eggers.dev/studio` covers each path under it, including the Home chat and board openings.
- The API checks the token of Access on each socket and each call, with the
  three `ACCESS_` secrets below. It refuses a request with no valid token.
  A request through the service binding carries no token, so it reaches only
  the public routes. See
  [a stranger reaches the studio](../architecture/stranger-reaches-the-studio.md#rules-the-journey-holds).

### The agent stats token

The agent stats collector sends its document to `POST /studio/agent-stats`
with a Cloudflare Access service token. Its own application on that one path
is more specific than the studio's, so Access lets only that token through
there. The API checks the token again: its application's audience, its
client ID in `common_name`, and no email. Every other route refuses it. Until
the two `ACCESS_AGENT_STATS_` secrets are set, the route answers 503. See
[the agent stats](../architecture/agent-stats.md#the-upload).

### The bank import token

`tools/bank-import.ts` sends bank-import blocks to `POST /studio/bank-import`
with its own Cloudflare Access service token, so an agent on the owner's
machine can import mined work without the studio screen. It works like the
agent stats token: its own application on that one path, a Service Auth
policy for that one token, and the API checks the audience, the client ID in
`common_name` and no email. Every other route refuses it, and the agent stats
token is refused here. Until the two `ACCESS_BANK_IMPORT_` secrets are set,
the route answers 503. To set it up:

1. Zero Trust > Access > Service Auth > Service Tokens: create the token
   `eggers.dev bank import`. Keep its client ID and client secret in
   1Password, in the environment `bank-import`, as `BANK_IMPORT_CLIENT_ID`
   and `BANK_IMPORT_CLIENT_SECRET`.
2. Zero Trust > Access > Applications: add the self-hosted application
   `Eggers.dev bank import` on `eggers.dev/studio/bank-import`, with one
   policy: action Service Auth, include the service token
   `eggers.dev bank import`. Copy its Application Audience (AUD) tag.
3. Set the two secrets of the API Worker:
   `bunx wrangler secret put ACCESS_BANK_IMPORT_AUD --config apps/api/wrangler.jsonc`
   with the AUD tag, and
   `bunx wrangler secret put ACCESS_BANK_IMPORT_CLIENT_ID --config apps/api/wrangler.jsonc`
   with the client ID.
4. Check it: `op-env-run bank-import -- mise exec -- bun tools/bank-import.ts --list-roles`
   prints the roles of the bank.

See [the machine import](../architecture/owner-imports-work.md#the-machine-import).

### The MCP token

`tools/mcp-bridge.ts` forwards stdio MCP requests to `POST /studio/mcp` with
its own Cloudflare Access service token, giving local MCP clients full studio
read/write access without a browser session. It uses the same credential
narrowing as the agent stats and bank import tokens: its own application on
that one path, a Service Auth policy for that one token, and the API checks the
audience, the client ID in `common_name` and no email (`apps/api/src/mcp.test.ts`).
Every other route refuses it, and browser tokens or other service tokens are
refused on `POST /studio/mcp`. Until the two `ACCESS_MCP_` secrets are set, the
route answers 503. To set it up:

1. Zero Trust > Access > Service Auth > Service Tokens: create the token
   `eggers.dev mcp`. Store its client ID and client secret in 1Password, in the
   environment `eggers-mcp`, as `EGGERS_MCP_CLIENT_ID` and
   `EGGERS_MCP_CLIENT_SECRET`.
2. Zero Trust > Access > Applications: add the self-hosted application
   `Eggers.dev mcp` on `eggers.dev/studio/mcp`, with one policy: action
   Service Auth, include the service token `eggers.dev mcp`. Copy its
   Application Audience (AUD) tag.
3. Set the two secrets of the API Worker:
   `bunx wrangler secret put ACCESS_MCP_AUD --config apps/api/wrangler.jsonc`
   with the AUD tag, and
   `bunx wrangler secret put ACCESS_MCP_CLIENT_ID --config apps/api/wrangler.jsonc`
   with the client ID. Then register the bridge in T3 Code via
   `t3_mcp_server_update` running
   `op-env-run eggers-mcp -- mise exec -- bun /home/clydeedgar/dev/eggers-dev/tools/mcp-bridge.ts`.

## Secrets

Each value lives in 1Password, in the vault of the project. The repository
holds only the names.

| Name                                                 | Where it is set                                 | What it is                                                                           |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`                               | GitHub repository secret                        | The deploy token. Only the Deploy workflow reads it                                  |
| `CLOUDFLARE_ACCOUNT_ID`                              | GitHub repository secret                        | The account that holds both Workers                                                  |
| `ACCESS_TEAM_DOMAIN`                                 | Secret of the Worker `eggers-dev-api`           | The Access team domain, `<team>.cloudflareaccess.com`, with or without `https://`    |
| `ACCESS_AUD`                                         | Secret of the Worker `eggers-dev-api`           | The Application Audience (AUD) tag of `Eggers.dev studio`                            |
| `ACCESS_OWNER_EMAIL`                                 | Secret of the Worker `eggers-dev-api`           | The one email that the studio application allows                                     |
| `X_BEARER_TOKEN`                                     | Secret of the Worker `eggers-dev-api`           | The app bearer token of the X API, for hiring posts on X. Capped at 50 posts a day   |
| `ACCESS_AGENT_STATS_AUD`                             | Secret of the Worker `eggers-dev-api`, optional | The Application Audience (AUD) tag of `Eggers.dev agent stats`                       |
| `ACCESS_AGENT_STATS_CLIENT_ID`                       | Secret of the Worker `eggers-dev-api`, optional | The client ID of the service token `eggers.dev agent stats`, such as `abc123.access` |
| `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`     | 1Password environment `agent-stats`             | The service token, which the collector sends. Never a Worker secret                  |
| `ACCESS_BANK_IMPORT_AUD`                             | Secret of the Worker `eggers-dev-api`, optional | The Application Audience (AUD) tag of `Eggers.dev bank import`                       |
| `ACCESS_BANK_IMPORT_CLIENT_ID`                       | Secret of the Worker `eggers-dev-api`, optional | The client ID of the service token `eggers.dev bank import`, such as `abc123.access` |
| `BANK_IMPORT_CLIENT_ID`, `BANK_IMPORT_CLIENT_SECRET` | 1Password environment `bank-import`             | The service token, which `tools/bank-import.ts` sends. Never a Worker secret         |
| `ACCESS_MCP_AUD`                                     | Secret of the Worker `eggers-dev-api`, optional | The Application Audience (AUD) tag of `Eggers.dev mcp`                               |
| `ACCESS_MCP_CLIENT_ID`                               | Secret of the Worker `eggers-dev-api`, optional | The client ID of the service token `eggers.dev mcp`, such as `abc123.access`         |
| `EGGERS_MCP_CLIENT_ID`, `EGGERS_MCP_CLIENT_SECRET`   | 1Password environment `eggers-mcp`              | The service token, which `tools/mcp-bridge.ts` sends. Never a Worker secret          |
| `PANGRAM_API_KEY`                                    | Secret of the Worker `eggers-dev-api`, optional | The Pangram Labs API key that enforces 100% human-written autogenerated resumes      |

The Durable Object reads the secrets and the variables of the API Worker
with Effect `Config`. The deploy token never reaches a runtime. See
[operator accounts](../operations/operator-accounts.md). The model needs no
secret: Workers AI answers through the binding `AI`. Only the optional
[Claude API](#optional-the-claude-api) adds two. Without `X_BEARER_TOKEN`
the X source is off and the studio says so; the deploy still requires it,
so a deploy never drops the source by mistake. See
[job sources](../architecture/job-sources.md).

## Run the production build on your machine

Nothing here reaches Cloudflare; `--dry-run` builds the `Laya` container image locally via Docker, while `wrangler dev --local` sets `enable_containers: false`.

```sh
# Both Workers bundle, and Wrangler prints the size of each. Nothing uploads.
mise exec -- bun tools/cloudflare-deploy.ts --dry-run

# The web Worker, with the API Worker behind its service binding, at port 18787.
cd apps/app && WEB_DEPLOY=cloudflare mise exec -- bun run build:web
cd dist/worker && NODE_ENV=development API_IDENTITY=dev MODEL_PROVIDER=off DECISION_PROVIDER=off mise exec -- bunx wrangler dev \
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
`NODE_ENV`, `API_IDENTITY`, `MODEL_PROVIDER` and `DECISION_PROVIDER` from the environment, since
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
   The model, DeepSeek V4.1 Flash, needs Workers Paid. It bills 0.30 US
   dollars per million input tokens, 1.20 per million output tokens, its
   reasoning included, and 0.006 per million cached input tokens. A public
   question costs about 0.2 cents and a fit rating about 1 cent, so the free
   10,000 neurons a day cover about 12 ratings. Those are estimates; check
   them against the gateway logs after the first week. The public chat stops
   at 300 questions a day and the ratings at 100. Past those, all model
   spend stops at 10 US dollars a calendar month, which the code holds; Home
   shows the month's spend. See
   [decision 0014](../decisions/0014-deepseek-on-workers-ai.md).
   - In the gateway `eggers-dev`, turn on rate limiting: 120 requests in 10
     minutes, with a sliding window. That limit holds even when the code of
     the daily cap fails. It passes the busiest hour of the public chat and a
     burst of fit ratings after an hourly pull, which rates at most 25 jobs
     and 100 in a day. Raise it when the logs show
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
   `Eggers.dev / ACCESS_OWNER_EMAIL`. Save the app bearer token of the X
   API, from the X developer console, as `Eggers.dev / X_BEARER_TOKEN`.

6. **API secrets.** Set each secret of the API Worker. Wrangler creates the
   Worker on the first secret. Paste each value from 1Password at the
   prompt.

   ```sh
   cd apps/api
   mise exec -- bunx wrangler secret put ACCESS_TEAM_DOMAIN
   mise exec -- bunx wrangler secret put ACCESS_AUD
   mise exec -- bunx wrangler secret put ACCESS_OWNER_EMAIL
   mise exec -- bunx wrangler secret put X_BEARER_TOKEN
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

   The public page stays empty until the owner fills the profile in the
   studio at `https://eggers.dev/studio`.

8. **Deploys from the workflow.** Turn on Actions for the repository, and
   point the Linux jobs at the CI machine, as
   [CI runners](./ci-runners.md#pick-the-machine) says. From then on, each
   green push to `main` deploys and proves itself, with the repository
   secrets of step 4.

## Optional: the Claude API

Workers AI is the default model. Claude Haiku is the second provider, which
one setting picks. See
[decision 0014](../decisions/0014-deepseek-on-workers-ai.md).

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

## The host name

`eggers.dev` is a custom domain of the web Worker `eggers-dev`. The custom
domain holds the DNS record of the host. The route `eggers.dev/*` covers each
path, and the routes of the API Worker are more specific. No other Worker in
the account serves `eggers.dev` or a studio host name.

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
