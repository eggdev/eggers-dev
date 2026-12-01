# Worktrees

Run several tasks in one repository at once, each in its own checkout. Each
checkout has its own branch, dependencies, ports, data and test output, so the
tasks do not share state. T3 Code makes a checkout for each lane that it
starts with a worktree. By hand, use plain git:

```sh
git worktree add ../eggers-dev.worktrees/cart-total -b fix/cart-total origin/main
cd ../eggers-dev.worktrees/cart-total
cp ../../eggers-dev/apps/api/.env.local apps/api/   # only when the task needs it
mise trust --quiet && mise exec -- bun install
```

mise refuses a config file in a new folder until it is trusted.

## What each checkout has of its own

| State                      | Where it lives                                 | Why it does not collide                                                                                                                  |
| -------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Dependencies and git hooks | `node_modules`, installed by the setup         | Each checkout runs `bun install`.                                                                                                        |
| Dev servers                | `http://<branch>.<app>.localhost:1355`         | Portless runs one proxy on port 1355 and gives each server its own port. In a linked worktree it adds the branch name to each host name. |
| Dev run record and lock    | `.data/dev.lock`, `.data/dev-run.json`         | Both are in the checkout. `dev --stop` stops only the servers of its own checkout.                                                       |
| Local database             | `.data/durable-object`                         | The Durable Object of `wrangler dev` keeps its SQLite file in the checkout. Tests use SQLite in memory.                                  |
| Journey output             | `test-results/journeys`, `test-results/visual` | Playwright writes in the checkout. Each journey runs against its own checkout's dev servers.                                             |

Port 1355 is shared on purpose. It is the one proxy, and it routes by host
name. The API's `PORT` default of 4000 and the web app's `DEV_API_URL`
fallback apply only outside `bun run dev`, which sets both.

## Remove a checkout

Stop that checkout's dev servers first with `mise exec -- bun run dev --stop`,
which leaves the other checkouts running. Then push or drop its work, and run
`git worktree remove <path>`.

## An external database

The database is a SQLite file of the local Durable Object, so each checkout
has its own. A project with an external database server must give each
checkout its own database name.
