# 0010: No model key by default

- **Status:** superseded by [0014](./0014-deepseek-on-workers-ai.md)
- **Date:** 2026-12-01

## Context

Record [0009](./0009-durable-object-sqlite.md) kept the AI Gateway in front
of the Claude API, and record
[0007](./0007-one-platform-runs-the-code.md) named Claude Haiku as the model.
So every model call needed an Anthropic key, an Anthropic account and a
spend limit in a second console, and each public question cost about 1.5
cents.

The owner did not want the chat to run on Anthropic alone. Cloudflare runs
its own models on Workers AI, through a binding of the Worker, with no key.
Its Agents chat starter uses Llama 4 Scout,
`@cf/meta/llama-4-scout-17b-16e-instruct`, and the free tier gives 10,000
neurons a day.

## Decision

Workers AI is the default provider of every model call: the public chat, the
Home chat, the fit rating and the resume. The model is Llama 4 Scout,
through the binding `AI` of the API Worker and the AI Gateway `eggers-dev`.
The product does not need an Anthropic key to run.

The Claude API stays as the second provider, which `MODEL_PROVIDER=anthropic`
picks. `packages/model` keeps one interface, `Model`, for both.
`workersAiModel` names the model, so a switch changes one line.

This record updates the model that record 0009 kept in front of the AI
Gateway, and the text of record 0007 that names Claude Haiku. Cloudflare
still runs all the code.

## Consequences

The owner's setup loses the Anthropic key and the Anthropic spend limit. The
free tier covers roughly 30 to 40 public questions a day, and Workers Paid
bills past that. The daily cap of 300 public questions and the rate limit of
the gateway stay the backstops.

Development and the tests call no model. The binding `AI` always calls
Cloudflare, so `apps/api/dev.ts` runs `wrangler dev --local` with
`MODEL_PROVIDER=off` unless a developer opts in.

Do not add a third provider, or a provider SDK for Workers AI. The binding
is the client.

**Revisit if:** the ratings or the chat answers of Llama 4 Scout fail the
owner's review, JSON mode answers fail as `unreadable` in more than 1 in 20
calls, or Workers AI costs more than 20 US dollars a month.
