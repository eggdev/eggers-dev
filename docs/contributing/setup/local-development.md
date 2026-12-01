# Local development

## Tools

[mise](https://mise.jdx.dev) pins Bun and Node in `mise.toml`. Run each command
through it:

```sh
mise install
mise exec -- bun install
mise exec -- bun run validate
```

`bun install` also installs the Git hooks. See
[Git hooks](./checks.md#git-hooks).

## Start the app

```sh
mise exec -- bun run dev
```

This is the only way to start the dev servers. It runs
[`tools/dev.ts`](../../../tools/dev.ts), which starts each app with an Nx `dev`
target through [portless](https://github.com/vercel-labs/portless). Portless
gives each app a stable name in place of a port:

| App        | Command          | URL                                    |
| ---------- | ---------------- | -------------------------------------- |
| `apps/app` | `one dev`        | `http://app.eggers-dev.localhost:1355` |
| `apps/api` | `bun run dev.ts` | `http://api.eggers-dev.localhost:1355` |

The name comes from the root `package.json` name. Each app gets `<app>.<name>`. In a linked Git worktree,
portless puts the branch name in front, so two checkouts never collide.

The API runs as in production. [`apps/api/dev.ts`](../../../apps/api/dev.ts)
starts `wrangler dev`, which runs the API Worker and its Durable Object on
the local Workers runtime. It reloads them when a file changes. The object
keeps its SQLite file in `.data/durable-object` of the checkout, so it needs
no database server. It runs the migrations before it takes a request. It
runs with the development identity, and its alarm runs the jobs, as in
production. The web app sends `/sync`, `/mcp` and `/studio/chat` to the API,
so the browser has one origin. Its server render reads the API at
`DEV_API_URL`. Delete `.data/durable-object` to start from an empty database.

## One copy of each server

The dev command never starts a second copy of a server:

1. It asks portless for the URL of each app.
2. It sends each app a health request through the portless proxy. The API
   answers `/health`, and the web app answers `/`.
3. It uses each server that answers again, and prints `reused`.
4. It starts each missing app, and waits until the app answers. Then it prints
   `started`.
5. When every server already runs, it prints the URLs and exits.

A lock file, `.data/dev.lock`, holds a second run until the first one has
started its servers. The second run then finds them and uses them again.

`mise exec -- bun run dev --check` prints `up` or `down` for each app. It exits
1 when an app is down.

`mise exec -- bun run dev --stop` stops the servers that a dev run in this
checkout started, and no others. While a run starts servers, it keeps
`.data/dev-run.json` with its own process id and each server's. `--stop` checks
each process's command line before it signals it, so a reused process id is
never hit. It stops the run, then kills any server left after 10 seconds. Run
it before you remove a checkout. See [Worktrees](./worktrees.md).

An agent hook refuses commands that start a server directly: `vite`,
`bun --watch`, an Nx `dev` target, `portless run`, `expo start` and `one dev`.
Its message points to the dev command. See
[agent hooks](../harness-engineering.md#agent-hooks). The same hook refuses
commands that start a simulator or make a native build. See
[native builds and devices](./native.md).

## Plain HTTP by default

Portless runs on port 1355 with plain HTTP. That port needs no `sudo`, and
plain HTTP needs no trusted certificate. For HTTPS, run
`mise exec -- bunx portless trust` once. Then set `PORTLESS_HTTPS=1` and
`PORTLESS_PORT=443` before the dev command. Trust adds a local certificate
authority to your system, so a person does it, never an agent.

## Names under localhost

Each dev server has a name under `localhost`, and each one is on this machine.
A browser and Bun resolve such a name to this machine themselves. Node asks
the resolver of the system. A system with systemd-resolved answers. A
container, a cloud agent's VM and macOS do not, so Node fails there with
`getaddrinfo ENOTFOUND api.eggers-dev.localhost`.

Two Node processes name a dev server: the server render of the web app reads
the API at `DEV_API_URL`, and a journey reads a server through Playwright. So
the dev command and the journey runner load
[`tools/localhost-names.mjs`](../../../tools/localhost-names.mjs) into each
Node process that they start, with `--import` in `NODE_OPTIONS`. The file makes
Node look up `localhost` for each name under it. No machine needs a line in
`/etc/hosts` or `portless hosts sync` for the dev servers or the web journeys.

Portless still prints `will not resolve. Run: portless hosts sync` on such a
machine. That is true for another program, such as `curl` or the iOS
simulator, which uses the resolver of its host.

A start command for each other app or service must be safe to run again, in
the same way. Add it as an Nx `dev` target, so the dev command starts it.

The workflow also exposes status, logs and stop for this task's stack. A stop
never shuts down another task. Document process ownership and restart behavior
so a replacement session can restore the same review environment.

UI checks use the real browser or native app. They never read a rendered
string in place of the interface. Follow [verification setup](./verification.md)
for platform access and criterion evidence.
