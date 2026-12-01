# Eggers.dev

One body of information about its owner: a profile and a knowledge bank of the
owner's work. A public page shows the profile and answers a visitor's questions
from the bank. The studio is where the owner adds to the information, pulls
jobs, rates fit and gets resumes. See
[project intent](./docs/contributing/project-intent.md).

The repository started from the Clutch template and forked from it on purpose.
See [decision record 0011](./docs/contributing/decisions/0011-fork-from-clutch-with-a-minimal-process.md).

## Start from a fresh clone

```sh
mise install
mise exec -- bun install
mise exec -- bun run validate
mise exec -- bun run dev
```

- `http://app.eggers-dev.localhost:1355` opens the app: One, React and React
  Native for Web.
- `http://api.eggers-dev.localhost:1355` is the API: Effect in a Cloudflare
  Worker and one Durable Object with SQLite, on the local Workers runtime of
  `wrangler dev`. It needs no database server.
- `bun run dev` uses servers that already run and starts only the missing ones.
  `bun run dev --check` shows which run.

[Portless](https://github.com/vercel-labs/portless) gives each app a stable
name in place of a port. See
[local development](./docs/contributing/setup/local-development.md). Make each
new part with a generator, such as
`mise exec -- bun nx g @tools/generators:feature billing`. See
[generators](./docs/contributing/setup/nx.md#generators).

## Deliver a change

Tasks live in [GitHub Issues](https://github.com/eggdev/eggers-dev/issues). Ask
your agent to use `$deliver` with the issue, feature or fix. See
[delivery](./docs/contributing/delivery.md) and
[pull requests](./.agents/skills/deliver/references/pull-requests.md).

## Documentation

Agents start at [AGENTS.md](./AGENTS.md). People start at the
[contributor documentation](./docs/contributing/index.md).
