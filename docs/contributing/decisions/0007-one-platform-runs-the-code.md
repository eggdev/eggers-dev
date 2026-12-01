# 0007: No second platform runs code

- **Status:** superseded by [0009](./0009-durable-object-sqlite.md)
- **Date:** 2026-11-20

## Context

The owner wanted the product on Cloudflare, and Postgres needs a host that
Cloudflare does not have. A sibling project runs its API on Neon Functions, its
web client on a Cloudflare Worker and its sign-in on Neon Auth. The owner found
that the two platforms fight: each one has its own compute, gate, model gateway
and preview system.

Kickoff compared three hosts for the API on 2026-11-20. The sync server holds
one WebSocket open for each client.

| Host                 | The sync socket                   | Change to the server       |
| -------------------- | --------------------------------- | -------------------------- |
| Cloudflare Container | Stays open                        | None                       |
| Vercel Functions     | Closes at the function time limit | State moves out of memory  |
| Neon Functions       | Closes after 15 silent minutes    | A port from Bun to Node.js |

## Decision

Cloudflare runs all the code. Neon is only Postgres, reached through a
connection string. The product does not use Neon Functions, Neon Auth, the Neon
AI Gateway, Vercel, or a second place that runs code.

The product uses four Cloudflare parts and no others: a Worker for the web
client, a Container for the API, Access as the gate of the studio, and the AI
Gateway in front of the Claude API. The model is Claude Haiku.

## Consequences

The Bun server runs as the template ships it. Cloudflare Access is the access
boundary, so the app has no sign-in screen. Any Postgres host can replace Neon,
because the product uses no Neon feature beyond Postgres.

The container deploy is new work that no Clutch project has proven. The API
takes 1 to 3 seconds to wake after it sleeps. The product pays for the Workers
Paid plan.

Do not add D1, KV, R2, Queues or Durable Object storage. Each one is a second
store, and the product has one copy of its information.

**Revisit if:** the container wake time breaks the first-screen budget, or the
monthly Cloudflare cost passes 20 US dollars.
