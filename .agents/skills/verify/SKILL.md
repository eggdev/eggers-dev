---
name: verify
description: Execute this repository's verify flows - the web journeys of the studio, the public page and notes, the SQLite session queue and the review helpers - with real subprocesses, retained transcripts and owned cleanup. Use for verifying changes in this repository; use setup-verification to add or maintain journeys.
---

# Verify eggers.dev

<!-- generated-by: setup-verification -->

This executor is committed with its configuration and feature map; the runner
lives in `tools/verification` and works without the authoring skill. The web
journeys need Chromium and the dev servers; no simulator or account sign-in is
needed. The session-queue and review-tools flows need no service or browser.

## Select

Read [features](./features/README.md). A flow is due when a changed file matches
its `paths` in [`verification.json`](./verification.json). A change to a feature,
its packages or the web app runs that feature's journeys. A change to
`packages/runtime` runs session-queue, and a change to `tools/verification` runs
review-tools. Run each due flow once. For a missing assertion invoke
setup-verification's authoring operation, then return here. Do not create
another verify skill or run an unrelated passing flow.

## Launch and doctor

From the repository root, with dependencies installed:

```sh
python3 tools/verification/verify.py --config .agents/skills/verify/verification.json doctor
```

Doctor checks Git identity, pinned Bun/SQLite availability and Python. Missing
dependencies are prerequisites; do not install or start a machine service as a
verification side effect. A journey flow reuses running dev servers. When one
is down, the journey runner starts the missing ones through `tools/dev.ts` and
stops only those. Missing Chromium is a prerequisite:
`bunx playwright install chromium`.

## Drive and retain proof

```sh
python3 tools/verification/verify.py --config .agents/skills/verify/verification.json run <flow>
mise exec -- bun run validate
```

Run only the selected flows, then the gate. Each run prints compact JSON naming
retained command transcripts and receipts outside the repository.
`DELIVERY_EVIDENCE_ROOT` selects a durable output directory. Write the flows
that ran, and their result, in the PR's Verification section. A passed flow
proves its named assertions; the gate is not native or deployed-app proof.

## Cleanup and limits

The runner checks process identity and cleans its command groups. The tests own
and remove their disposable SQLite files and fixture processes; evidence remains.
Success requires a stable source fingerprint before and after execution.
Graceful interruption finalizes a failed receipt. After abrupt loss, `stop`
reconciles persisted command ownership; uncertain cleanup fails closed.

```sh
python3 tools/verification/verify.py --config .agents/skills/verify/verification.json stop
```

No native flow is runnable: the fallback refuses native-labelled flows because
a per-checkout lock cannot enforce a host-wide device lease. Logs are
local-only. Report these as prerequisites, not passes.
