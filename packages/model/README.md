# Model

The one door to a language model, on the server only: a structured answer, or a talk whose reply streams as text. Cloudflare Workers AI answers by default, and the Claude API is the optional second provider.

- `service/model.ts` declares `Model`, the model IDs and the shape of each request. `ask` takes instructions, context, question and a JSON schema. `chat` takes instructions, context, the earlier turns and the newest message, and streams the reply.
- `service/ai-binding.ts` declares `AiBinding`, the Worker's `AI` binding, which the API server app provides.
- `runtime/model.server.ts` is the live Layer, `ModelLive`. It picks the provider from `MODEL_PROVIDER`.
- `runtime/workers-ai.server.ts` calls Workers AI through the `AI` binding. `runtime/claude.server.ts` calls the Claude API through the official SDK. `runtime/google.server.ts` calls Google Gemini over its OpenAI-compatible endpoint. `runtime/openai.server.ts` calls an OpenAI-compatible HTTP server (such as self-hosted Spark behind Cloudflare Access).
- `config/model.ts` reads `MODEL_PROVIDER`, `MODEL_FALLBACK_PROVIDER`, `AI_GATEWAY_ID`, `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `GOOGLE_MODEL`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_API_KEY`, `OPENAI_CF_ACCESS_CLIENT_ID`, and `OPENAI_CF_ACCESS_CLIENT_SECRET`. With no binding, no key, no URL, or `MODEL_PROVIDER=off`, the model is not connected.
- `types/model-failed.ts` names each reason a call can fail.
- `contract/budget.ts` holds `monthlyModelBudgetUsd`, 10 US dollars a month, and the words a screen shows about it. `service/spend.ts` holds `ModelSpend`, the ledger of each month's spent and held dollars, the cost and the worst-case hold of a call, and `budgeted`, which holds each call's worst case before it runs, refuses it as `over-budget` past the budget, and settles it when it ends. `service/provider.ts` declares `ModelProvider`, a provider before the budget.
- `testing/model.ts` gives a scripted fake, which streams a scripted reply word by word, and a model that is not connected. `testing/workers-ai.ts` gives a fake `AI` binding and the answers of Workers AI in their real shapes. No test calls the API.

The package has no sync contract and no client module. A screen imports only `contract/budget.ts`, which is plain values and functions.

See [the model seam](../../docs/contributing/architecture/model.md).

This package has these sections: `contract/`, `types/`, `config/`, `service/`, `runtime/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
