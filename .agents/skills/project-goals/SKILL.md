---
name: project-goals
description: Align architecture, model routing, privacy boundaries, and scope decisions with Eggers.dev's 4 hard invariants and 122 owner rulings.
---

# Eggers.dev Project Goals

Consult this skill whenever scoping features, storage changes, model calls, or security boundaries in `eggdev/eggers-dev`.

## 1. One Product, Four Hard Invariants

Eggers.dev holds one body of career information about Brendan Eggers across a public SSR site and a private Cloudflare Access Studio. Every change must preserve all four invariants in `docs/contributing/architecture/primitives.yaml` (verified by `check-primitives-proof`):

1. **`one-copy`:** The public page and Studio read the same profile and bank inside one `Space` SQLite Durable Object (`apps/api/src/space.ts`) in Eastern North America (`enam`), with request-time SSR and no build-time cache ([0008](../../../docs/contributing/decisions/0008-render-the-public-page-on-each-request.md), [0009](../../../docs/contributing/decisions/0009-durable-object-sqlite.md)). Writing posts publish explicitly; profile and public bank edits appear on the next request.
2. **`private-stays-private`:** Nothing marked `private`, and no job, fit rating, tailored resume, draft post, reference email, or Studio Home chat message ever crosses `/public/*` or the `Internal` Worker service binding (`apps/api/src/worker.ts`).
3. **`only-the-owner-writes`:** Public visitors never mutate career state. Studio `/sync` and `/studio/query/*` require the owner's Cloudflare Access identity; machine endpoints (`/studio/mcp`, `/studio/bank-import`, `/studio/agent-stats`) each require their dedicated single-purpose Cloudflare Access service token (`apps/api/src/access.ts`), and `X-Eggers-Mcp-Mode: readonly` blocks all MCP write tools with `403`.
4. **`nothing-invented`:** Every number, employer, title, technology, and claim in a fit rating, tailored resume, general resume, LinkedIn draft, or interview prep must trace to cited facts in the bank (`packages/jobs/service/fit.ts`, `packages/jobs/service/resume.ts`).

## 2. Architecture and Storage Non-Goals

- **No external database server:** All 37+ tables live in Durable Object SQLite via pure `effect/sql` ([0016](../../../docs/contributing/decisions/0016-effect-ui-and-scalable-sync-rebuild.md)). Do not introduce Postgres, Neon, Drizzle, React, or Expo.
- **Additive, zero-loss migrations:** Every schema migration in `packages/*/repo/migrations/` must preserve all retained production rows idempotently (`apps/api/src/migration-compat.test.ts`, `apps/api/src/retained-state-space-upgrade.test.ts`).
- **Scalable sync boundary:** Heavy `jobs` collections (`Job`, `Fit`, `Resume`, `InterviewPrep`, `Contact`, `BoardSummary`, `CompanyApplyGuide`) stay off eager `/sync` snapshots and load through cursor-paginated `/studio/query/*` routes invalidated by `StudioPulse`.

## 3. Model Routing, Triage, and Prompt-Injection Defense

- **Local Spark Glimmer first, never paid cloud lock-in:** Production targets self-hosted `muse-glimmer-1.5-30b` over OpenAI-compatible HTTP (`MODEL_PROVIDER=openai` in `packages/model/runtime/openai.server.ts`) with automatic `workers-ai` fallback and `ModelSpend` reservation/settlement (`apps/api/src/spend-ledger.ts`). Local `wrangler dev` defaults to `MODEL_PROVIDER=off` so dev runs spend zero tokens unless explicitly opted into loopback `openai` or `workers-ai`.
- **Two-stage job funnel:**
  1. Deterministic hard stops (location, remote policy, work authorization, sponsorship, pay floor in `packages/jobs/service/hard-stops.ts`) reject mismatched listings before any model call.
  2. Offline `Laya` Cloudflare Container (`mmBERT-base`, [0015](../../../docs/contributing/decisions/0015-laya-container-triage.md)) screens incoming `Found` postings rapidly without burning LLM quota, escalating only high-signal or `Saved` jobs to deep two-sided fit analysis.
- **Untrusted listing defense:** Third-party job postings and introduction requests are untrusted data (`packages/jobs/contract/prompt-guard.ts`). Listings containing agent instructions or trap words raise `promptAlerts` to the owner, never auto-trigger resume writing, and scrub trap terms when manually overridden with `allowFlagged: true`.
