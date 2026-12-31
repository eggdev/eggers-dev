# Grounded Q&A and Laya

## Surface and entry points

- **Public visitor chat:** `packages/chat/` (`packages/chat/runtime/routes.server.ts`) serves `GET /public/chat/status` and streamed NDJSON answers on `POST /public/chat`, forwarded by `apps/web/lib/public-page/read-public.ts` with Cloudflare IP rate limiting and `eggers_owner` visitor attribution; Studio review lives at `/studio/chat`, `/studio/chat/spend`, and `/studio/visitors`.
- **Model & Laya runtime:** `packages/model/runtime/model.server.ts` routes structured `ask` and streaming `chat` calls across `openai` (self-hosted Spark `muse-glimmer-1.5-30b` in `packages/model/runtime/openai.server.ts`), `workers-ai`, `google`, `anthropic`, or `off`, budgeted by `apps/api/src/spend-ledger.ts`. `packages/model/runtime/laya.server.ts` and `apps/api/laya/` run offline rapid job triage.
- **Verifiable DOM selectors:** `aria-label="Ask a question"`, `aria-label="Conversation"`, `aria-label="Suggested questions"`, `aria-label="Waiting for answer"`, `aria-label="Home chat"`, `aria-label="Visitor chats"`.

## Invariants and contracts

- **Hidden when disconnected:** When `MODEL_PROVIDER=off` (or no upstream is configured), `GET /public/chat/status` reports `{"connected":false}` and the public page renders zero chat heading or input (`features/public-page/journeys/public-chat.journey.ts`).
- **Public-only chat context (`private-stays-private`):** Public chat prompts read strictly from the public profile and public bank, never private roles, projects, facts, jobs, or Studio talks, and enforce same-origin `POST` checks plus 64 KB body bounds.
- **Budgeted spend & clean fallback:** `Spend.budgeted` reserves worst-case monthly cost before calling an upstream provider, settles actual token usage on completion, and falls back prior to first streamed chunk on availability errors (`busy`, `no-answer`, `not-connected`).

## Executable proof

```sh
mise exec -- bun test packages/model packages/chat apps/api/src/spend-ledger.test.ts apps/api/src/dev-model.test.ts
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey public-chat
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey public-reads-pass-access
```

## Failure modes and negative controls

- Never add `OPENAI_BASE_URL` to `apps/api/wrangler.jsonc` `vars` (doing so overwrites the production Cloudflare Secret on deploy); pass loopback dev overrides only through `apps/api/src/dev-model.ts` or development-only `POST /dev/model`.
- Negative control: verify cross-origin `POST /public/chat` returns `403` and an aborted stream settles its reserved spend hold instead of leaking monthly budget (`apps/api/src/spend-ledger.test.ts`).
