# 0014: No model key by default, and DeepSeek V4.1 Flash answers on Workers AI

- **Status:** amended by [0015](./0015-laya-container-triage.md)
- **Date:** 2026-12-03

## Context

Record [0010](./0010-workers-ai-default-model.md) made Workers AI the default
provider, with Llama 4 Scout, and said to revisit when its ratings or chat
answers fail the owner's review. They did. A fit rating said the owner had no
MCP experience, though the bank holds three MCP projects with facts, and the
public and Home chats answered weakly.

The owner first picked GLM 5.3 Flash, but Cloudflare deprecated it on
2026-11-20. Workers Paid is active on the account.

## Decision

Every model call, the public chat, the Home chat, the fit rating and the
resume, runs on DeepSeek V4.1 Flash,
`@cf/deepseek-ai/deepseek-v4.1-flash-1017`. The rest of record 0010 holds:

- Workers AI stays the default provider, through the binding `AI` of the API
  Worker and the AI Gateway `eggers-dev`, with no key.
- The Claude API stays the second provider, which `MODEL_PROVIDER=anthropic`
  picks, behind the one interface `Model`.
- No third provider, and no provider SDK for Workers AI. The binding is the
  client.

The model answers in the shape of an OpenAI chat completion and reasons
before it answers. `packages/model` maps each request's `effort` to
`reasoning_effort` (`low` to `low`, `medium` to `high`, `high` to `max`), and
only the answer's `content` reaches a caller, never its reasoning.

All model spend has a hard cap of 10 US dollars per calendar month, UTC,
`monthlyModelBudgetUsd`, on Claude too. Before a call runs, a ledger in the
Durable Object holds its worst case in one transaction, and refuses it as
`over-budget` past the cap. The hold settles to the call's cost (neurons, or
tokens) in the month it was admitted; a call with no whole usage stays at
its hold.

## Consequences

- Reasoning counts in the output tokens, so each feature's `maxTokens`
  leaves room for it. A fit rating at `medium` reasoned for 6,000 to 8,000
  tokens on a small invented bank, about 50 seconds, so the rating and the
  resume have 32,000.
- Price: 0.30 US dollars per million input tokens, 1.20 per million output
  tokens and 0.006 per million cached input tokens. Workers AI caches a
  repeated prefix by itself, so the stable order of the prompt keeps the
  bank cheap. A fit rating costs about 1 cent, and a public question about
  0.2 cents, so 10 dollars is about 1,000 ratings.
- A cancelled talk costs its whole hold, and Claude is priced at its dearer
  long-prompt tier, so the cap errs low.
- The free daily neurons cover about 12 ratings, so the account needs
  Workers Paid, which it has. Development and the tests call no model.

**Revisit if:** the ratings or the chat answers fail the owner's review
again, more than 1 in 20 calls fail as `unreadable` or `too-long`, the
budget runs out before the 20th of a month, or Cloudflare deprecates this
model.
