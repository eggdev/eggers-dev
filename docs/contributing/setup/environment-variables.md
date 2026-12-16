# Environment variables

Effect `Config` defines each environment variable. It is the source for the
types and for the runtime check. Each package reads its own variables in
`config/`. An app reads its runtime variables in its composition root.

## Rules

- **Fail fast.** Startup checks the environment against the schema. A missing
  or bad required value stops startup. See
  [fail loudly in the right module](../../principles/fail-loudly.md).
- **Say where to get the value.** The error message names the variable and
  where to get its value.
- **One change for a new variable.** Update the example env file, the schema
  and the deploy workflow in the same change.
- **Fall back only for optional metadata.** When a value is optional metadata,
  such as a release name or a sample rate, startup ignores a bad value and logs
  a warning. Any other bad value stops startup.
- **Secrets stay secret.** Put a secret in the deploy secret store, never in a
  plain variable or in the example env file.

## Example

```ts
// packages/mail/config/keys.ts
export const mailConfig = Config.all({
  apiKey: Config.Redacted('MAIL_API_KEY'),
  from: Config.String('MAIL_FROM').pipe(Config.withDefault('hello@example.com')),
});
```

A Layer reads the `Config` when it builds. A missing `MAIL_API_KEY` stops
startup with an error that names the variable.

## Add a variable

1. Add it to the `config/` of the package that reads it.
2. Add it to the example env file with a safe local value.
3. Add it to the deploy workflow as a variable or a secret.
4. Add its secret name to [operator accounts](../operations/operator-accounts.md)
   when a vendor issues it.
5. Add a row to the table below.

## Variables

| Name                  | Required | Secret | Purpose                                                                                             |
| --------------------- | -------- | ------ | --------------------------------------------------------------------------------------------------- |
| `PORT`                | No       | No     | The API port in development. The default is 4000                                                    |
| `HOST`                | No       | No     | The API address in development. The default is 127.0.0.1                                            |
| `NODE_ENV`            | Deployed | No     | `production` in the API Worker, `development` in `apps/api/dev.ts`                                  |
| `DEV_USER_ID`         | No       | No     | The development actor's user ID                                                                     |
| `DEV_ORGANIZATION_ID` | No       | No     | The development actor's organization ID                                                             |
| `SYNC_ORIGINS`        | Deployed | No     | Origins that may open the sync socket, comma-separated                                              |
| `SYNC_LOG_KEEP_DAYS`  | No       | No     | Days of sync events to keep. Without it, the log keeps all                                          |
| `MODEL_PROVIDER`      | No       | No     | `workers-ai`, the default, `anthropic` or `off`. Dev runs use `off`                                 |
| `AI_GATEWAY_ID`       | No       | No     | The AI Gateway of each Workers AI call. Without it, no gateway                                      |
| `DECISION_PROVIDER`   | No       | No     | `laya` (the `Laya` container in deploy) or `off`. Dev runs use `off` unless `LAYA_BASE_URL` opts in |
| `LAYA_BASE_URL`       | No       | No     | Local Laya HTTP origin (e.g. `http://127.0.0.1:8000`) overriding `LayaBinding` in dev/workerd tests |
| `ANTHROPIC_API_KEY`   | No       | Yes    | The Claude key, for `MODEL_PROVIDER=anthropic` only                                                 |
| `ANTHROPIC_BASE_URL`  | No       | No     | Another address for the Claude API, such as Cloudflare AI Gateway                                   |
| `DEV_API_URL`         | No       | No     | The API that the dev server of the web app reads. The dev command sets it                           |
| `SITE_ORIGIN`         | Deployed | No     | The public origin, for the canonical link and the sitemap                                           |
| `ONE_BUFFERED_SSR`    | Deployed | No     | `1` buffers the server render, so it keeps the native web styles                                    |
| `WEB_DEPLOY`          | No       | No     | `cloudflare` builds the web client as a Cloudflare Worker                                           |
| `API_IDENTITY`        | Deployed | No     | `cloudflare-access` checks Access tokens. The API Worker sets it                                    |
| `ACCESS_TEAM_DOMAIN`  | Deployed | Yes    | The Cloudflare Access team domain that signs the tokens                                             |
| `ACCESS_AUD`          | Deployed | Yes    | The audience tag of the studio's Access application                                                 |
| `ACCESS_OWNER_EMAIL`  | Deployed | Yes    | The owner's email, the one identity the API accepts                                                 |
| `X_BEARER_TOKEN`      | Deployed | Yes    | The X API's app bearer token. Without it, the X source is off                                       |

The deployed values live in the Wrangler config of each Worker, and the
secrets in Cloudflare. See [deploy](./deploy.md#secrets). The Durable Object
of the API reads each variable and secret of its Worker with Effect `Config`,
through `ConfigProvider.fromEnv`, so the API reads no `process.env`.

## The model in development

A dev run calls no model. `apps/api/dev.ts` sets `MODEL_PROVIDER=off` and
`DECISION_PROVIDER=off`, and runs `wrangler dev --local`, so neither the `AI`
binding nor Laya containers start locally. The studio then says that its
model is not connected, and each journey runs that branch.

To opt in locally, set `MODEL_PROVIDER=workers-ai` (or point
`DECISION_PROVIDER=laya LAYA_BASE_URL=http://127.0.0.1:8000` at a local Laya
server) when invoking `mise exec -- bun run dev`. `MODEL_PROVIDER=workers-ai`
drops `--local`, calls Cloudflare (spending neurons via `wrangler login`), and
still passes no Claude secret unless configured. See [the studio's model](../architecture/model.md).
