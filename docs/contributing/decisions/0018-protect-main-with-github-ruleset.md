# 0018: Protect main with an active GitHub ruleset

- **Status:** accepted
- **Date:** 2026-12-30

## Context

Record [0011](./0011-fork-from-clutch-with-a-minimal-process.md) left `main`
without a GitHub branch protection rule or repository ruleset, relying on
`bun run pr merge` to check CI statuses in the local session, and `clutch.yaml`
marked `protected_main` as `waived`. Now multiple autonomous agent worktrees and
Lander operate concurrently against `eggdev/eggers-dev`. Without server-side
enforcement on GitHub, an out-of-band push, a stale branch or an unguarded CLI
call could bypass required checks, rewrite history or delete `main`.

## Decision

We adopt `protected_main` in `clutch.yaml` and enforce an active GitHub
Repository Ruleset on `refs/heads/main`:

1. Every change to `main` lands through a pull request with linear history
   (squash merge), never a direct push.
2. Force-pushes (`non_fast_forward`) and branch deletion (`deletion`) on `main`
   are blocked at the forge.
3. GitHub requires the repository's CI checks (`validate`, `commits`, `secrets`
   and `journeys`) to pass on the PR head before merge.
4. Each green push to `main` triggers the `Deploy` workflow, which stamps the
   exact 40-character Git commit SHA into both Workers and fails closed unless
   both `/version` and `/public/version` report that SHA alongside live Access
   and `/studio/mcp` boundary checks.

This amends [0011](./0011-fork-from-clutch-with-a-minimal-process.md).

## Consequences

Neither a human CLI slip nor a concurrent autonomous agent can push directly to
`main`, force-push over landed commits or merge a PR with red or missing CI
checks. Lander and `gh pr merge --squash` follow the same server-enforced gate.

**Revisit if:** the CI job names in `.github/workflows/ci.yml` change, so the
ruleset's required status check contexts must be updated in lockstep.
