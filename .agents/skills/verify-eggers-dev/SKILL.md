---
name: verify-eggers-dev
description: Launch isolated worktree workerd + Vite stacks, run 3-device Playwright journeys, verify all 4 hard invariants and MCP/Access boundaries, and clean up owned processes.
---

# Verify Eggers.dev

Use this operational playbook and the 4-H2 feature maps in [references/features/README.md](./references/features/README.md) to verify `eggdev/eggers-dev` changes end-to-end without polluting sibling worktrees.

## Launch

Each git worktree isolates its own Durable Object SQLite directory (`.data/durable-object`) and dev run lock (`.data/dev.lock`). Portless prefixes route hostnames automatically per linked worktree. To isolate the portless state directory completely in CI or parallel agent lanes, set `PORTLESS_STATE_DIR` and `DEV_PERSIST_TO`:

```sh
export PORTLESS_PORT=2355
export PORTLESS_HTTPS=1
export PORTLESS_TAILSCALE=0
export PORTLESS_STATE_DIR="${TMPDIR:-/tmp}/eggers-portless-$(basename "$PWD")"
export DEV_PERSIST_TO="$PWD/.data/durable-object"
mise exec -- bun run dev
```

By default `apps/api/dev.ts` runs `wrangler dev --local` with `NODE_ENV=development`, `API_IDENTITY=dev`, `MODEL_PROVIDER=off`, and `DECISION_PROVIDER=off` so local runs require zero cloud credentials and burn zero tokens. To opt into a local loopback OpenAI-compatible model endpoint (such as Spark `llama-swap` on `http://127.0.0.1:8092/v1`), pass `MODEL_PROVIDER=openai OPENAI_BASE_URL=http://127.0.0.1:8092/v1`.

## Doctor

Before driving journeys, verify toolchains, server readiness, and build revision endpoints:

```sh
python3 tools/verification/verify.py --config .agents/skills/verify/verification.json doctor
mise exec -- bun tools/dev.ts --check
```

Check observable readiness on the worktree's resolved portless URLs (`mise exec -- ./node_modules/.bin/portless list`):

- API Worker (`apps/api`): `GET /health` returns `200 ok`, and `GET /public/version` returns `200` JSON `{ "service": "eggers-dev-api", "revision": "..." }`.
- Web app (`apps/web`): `GET /` returns `200` SSR HTML, and `GET /version` returns `200` JSON `{ "service": "eggers-dev-web", "revision": "...", "apiRevision": "..." }`.

## Drive

Select the due feature map in [references/features/README.md](./references/features/README.md), run its unit tests and Playwright journeys, then run the full repository gate:

```sh
# Run a specific journey on Phone (WebKit 390x844), or all 3 devices (Phone, Tablet, Desktop):
JOURNEY_ALL_DEVICES=1 JOURNEY_REQUIRE_NONEMPTY=1 mise exec -- bun run journey <journey-id>

# Run all retained web journeys + zero-work guard + 4/4 hard-invariant measure proof:
JOURNEY_ALL_DEVICES=1 JOURNEY_REQUIRE_NONEMPTY=1 mise exec -- bun tools/journeys/run.ts --all
mise exec -- bun tools/check-primitives-proof.ts --require-passed-measures

# Run full repository static, unit, migration, contract, and seam-protocol checks:
mise exec -- bun run validate
```

For post-deploy live canary verification against `https://eggers.dev`:

```sh
DEPLOY_SHA="$(git rev-parse HEAD)" mise exec -- bun tools/cloudflare-deploy.ts --verify-only
```

## Evidence

Every verified change retains four artifacts before PR merge:

1. **Journey measures (`test-results/journeys/measures/<id>.json`):** Per-device (`Phone`, `Tablet`, `Desktop`) pass status, `CLS < 0.01` layout-shift measurements, axe accessibility audit results, optical hygiene checks, and duration timings.
2. **Hard-invariant proof (`tools/check-primitives-proof.ts --require-passed-measures`):** Confirms `one-copy`, `private-stays-private`, `only-the-owner-writes`, and `nothing-invented` all executed and passed.
3. **Receipts (`tools/verification/verify.py`):** Durable transcripts and source-tree fingerprints written outside the checkout (`DELIVERY_EVIDENCE_ROOT` when set).
4. **Live revision canary (`tools/cloudflare-deploy.ts`):** Exact 40-character Git SHA match on both `https://eggers.dev/version` and `https://eggers.dev/public/version`, `GET /` `200`, stranger `GET /studio` `302`/`403`, and unauthenticated `POST /studio/mcp` `403`.

## Cleanup

Stop only the servers owned by the current worktree checkout, never killing shared proxies or sibling worktrees:

```sh
mise exec -- bun tools/dev.ts --stop
python3 tools/verification/verify.py --config .agents/skills/verify/verification.json stop
```

To reset disposable local Durable Object SQLite data in an isolated worktree after destructive migration experiments, stop the worktree's dev servers first and remove `$PWD/.data/durable-object`.

## Helpers

- `tools/dev.ts`: Worktree-aware portless launcher (`--only apps/api,apps/web`, `--check`, `--stop`, `--sweep`).
- `tools/journeys/run.ts`: Playwright journey orchestrator with automatic server warmup (`tools/journeys/warm.ts`) and `JOURNEY_REQUIRE_NONEMPTY=1` zero-work guard.
- `packages/journeys/testing/grounded-openai-mock.ts`: Deterministic loopback OpenAI-compatible `/v1/chat/completions` fixture server paired with `dev-space-id` cookie isolation and `POST /dev/model` in `apps/api/src/space.ts` (`NODE_ENV=development` only).
- `tools/check-primitives-proof.ts`: Mechanical gate asserting all `4/4` hard invariants in `docs/contributing/architecture/primitives.yaml` resolve to retained passing journeys.
- `tools/check-seam-protocol.ts`: Runs `/home/clydeedgar/models/agent-lab/harness/check_seam_protocol.py` on Spark to enforce cross-package seam propagation (`H-SEAM-01`), query test coverage (`H-TEST-01`), TypeScript safety (`H-EFF-01`), and Effect UI review (`H-UI-01`).
