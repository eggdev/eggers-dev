# Evidence Taxonomy & Technical Depth

Adapted from [ZhangJYe/repo-resume-miner](https://github.com/ZhangJYe/repo-resume-miner) (MIT). Classify every candidate highlight before writing a project fact or interview note.

## Evidence Levels

### `implemented` (eligible for `tier: "bank"`)

Allowed only when the repository contains direct, inspected evidence:

- **Source code:** classes, functions, services, UI flows, or modules implementing the behavior.
- **Configuration & infra:** frameworks, routing, caches, queues, databases, auth, CI workflows, Docker/Kubernetes/Cloudflare deploy configs.
- **Data artifacts:** schemas, migrations, SQL indexes, ETL/sync scripts, contracts.
- **Verification:** unit/integration/E2E tests, fixtures, benchmarks, eval scripts.
- **Code-matched docs:** architecture docs or READMEs confirmed against actual code.

### `inferred` (requires restrained wording, or `tier: "bank+question"`)

Allowed when multiple concrete artifacts support a higher-level engineering property that is not explicitly benchmarked or documented:

- Clear contract/service/repo/UI separation exists without a formal architecture doc → describe the concrete module boundaries, not "enterprise microservice architecture".
- Cache wrapper + TTL keys exist without load-test numbers → "added TTL-backed caching to avoid repeat database lookups", not "reduced latency by 60%".
- Tool schemas + model client exist without an autonomous planner loop → "built structured tool-calling layer", not "autonomous multi-agent platform".

### `extensible` (never put in `bank-import`)

Unimplemented future work. Keep strictly in optional "Optimization / Gap Notes" for the owner:

- LLM chat exists with no retriever/vector index → do not claim RAG.
- Tests exist with no CI workflow → do not claim CI/CD automation.
- Local benchmark script exists with no production telemetry → do not claim production SLA/p95 improvements.

## Technical Depth (L1–L4)

- **L1 — Basic implementation (context only, not a headline fact):** simple CRUD endpoints, thin wrappers, basic form validation, one-off scripts, minor lint/dependency bumps.
- **L2 — Solid engineering (supporting fact):** clear module boundaries, schema/contract validation, unified error handling, reusable client/service abstractions, automated tests, CI/deploy hygiene.
- **L3 — Deep technical implementation (core resume fact):** non-trivial multi-module core path; concurrency, idempotency, retry/backoff, locks, or cache consistency; schema/index or local-first sync design; full RAG/search/eval pipeline; workflow orchestration with failure recovery.
- **L4 — Platform / Staff-level systems design (headline fact, use only when clearly proved):** extensible multi-provider or multi-tenant platform abstraction, end-to-end verification/eval/grounding harness, production reliability/observability/rollback architecture, or shared foundation reused across multiple apps/teams (verify reuse count via `tools/repo-evidence.ts --author`).

## Code Evidence Patterns by Domain

- **Backend & APIs:** routes/controllers, middleware, auth/RBAC, pagination, idempotency keys, rate limiting, structured error envelopes, GraphQL/RPC/REST contracts.
- **Data & Sync:** SQL/ORM schemas, migrations, composite indexes, transactional boundaries, advisory locks, offline/local-first sync queues, conflict resolution, ETL/batch pipelines.
- **Reliability & Performance:** retries with backoff, timeouts, circuit breakers, dead-letter queues, caching + invalidation, connection pooling, streaming/chunking, bundle/query budgets.
- **AI / LLM / Agents:** provider abstractions, structured JSON schema outputs, grounding/verification judges, embeddings/hybrid search (BM25 + vector), reranking, tool registries/MCP, eval suites and regression fixtures.
- **Frontend & Mobile:** state/data fetching architecture, accessibility (`aria-*`, keyboard nav, focus management), offline/optimistic updates, responsive/cross-platform shared modules, visual/journey verification.
- **Infra & Security:** CI/CD pipelines, OIDC/secret scanning, IaC/containers/edge workers, migration safety checks, least-privilege auth boundaries.
