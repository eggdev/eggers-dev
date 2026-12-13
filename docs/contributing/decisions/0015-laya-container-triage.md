# 0015: Self-hosted Laya container for rapid job triage

- **Status:** accepted
- **Date:** 2026-12-13

## Context

Record [0009](./0009-durable-object-sqlite.md) ruled out Cloudflare Containers for hosting the API and database, and record [0014](./0014-deepseek-on-workers-ai.md) routed every fit rating through DeepSeek V4.1 Flash on Workers AI. As discovery sources grew across watched boards, the board catalog, Hacker News, and X, off-target roles (such as administrative or sales postings matching broad preferences) still entered `jobs_jobs` and consumed deep LLM quota.

## Decision

Add one CPU Cloudflare Container class (`Laya`, `standard-1`, `sleepAfter: '2m'`, `enableInternet: false`) running an offline baked image of `convaiinnovations/laya` (`multilingual` mmBERT-base) in `apps/api/laya/Dockerfile`. `packages/model` exposes it behind `DecisionModel` (`LayaBinding` in Workers, `LAYA_BASE_URL` in dev/workerd, fake/disconnected in tests).

Before external scrapers write new `Found` jobs into `jobs_jobs`, `screenDiscovered` scrubs untrusted text and evaluates two-stage triage:

- **Separate states:** `careerProfileOf` classifies the owner's direction and `postingStateOf` classifies each posting independently against a single `job_family` question, avoiding encoder attention bleed between candidate and posting text.
- **Pre-storage gate and cache:** Off-target postings are excluded from `jobs_jobs` and cached in server-only `jobs_screened` (`posting_key`, `content_hash`, `profile_version`) so repeat hourly pulls skip unchanged rejections. Manual `addJob`, existing held jobs, and unfiltered `jobs_board_summaries` / `jobs_board_openings` remain intact.
- **Two-stage escalation:** Kept jobs receive an immediate `depth: 'quick'` `Fit` row that does not consume the 100-per-day deep rating cap. Only `'Apply'` quick fits (and `quick` jobs moved to `Saved`) automatically escalate to DeepSeek V4.1 Flash. Automated resume generation remains blocked until deep analysis completes on an unflagged listing. Disconnected or ambiguous screening fails open.

## Consequences

- `apps/api/wrangler.jsonc` declares container `Laya` and Durable Object migration `v3` (`new_sqlite_classes: ["Laya"]`). Deploying `eggers-dev-api` builds the Linux `amd64` container image cleanly and requires `Account: Containers Edit` on `CLOUDFLARE_API_TOKEN`.
- Idle hours incur zero container compute charges (`sleepAfter: '2m'`), and local `dev` defaults `DECISION_PROVIDER` to `off` unless `LAYA_BASE_URL` opts in.

**Revisit if:** cold starts exceed `standard-1` tolerances, mmBERT-base misclassifies target engineering postings across new boards, or Workers AI offers equivalent sub-second calibrated zero-shot classification natively.
