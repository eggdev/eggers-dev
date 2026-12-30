# 0011: No Clutch sync and no process machinery past the minimum

- **Status:** amended by [0018](./0018-protect-main-with-github-ruleset.md)
- **Date:** 2026-12-01

## Context

The repository started from the Clutch template, with about 20,000 lines of
process machinery: a Markdown tracker, auto-merge, auto-revert, agent review,
changesets and releases, a factory tree, ratchets, risk tiers, a capability
doctor, a flaky quarantine, kickoff slots and docs-policing checks. GitHub
Actions is off and Local CI runs four jobs, so most of it never ran. What did
run drifted: shipped tracker issues still said `todo`, and the doctor ran a
`latest` Clutch binary that could break `validate` with no change here. An
audit listed 65 pieces, and the owner decided each one on 2026-12-01.

## Decision

We fork from Clutch on purpose and take no `clutch sync`. We keep a minimal
process:

1. Tasks are GitHub Issues. A PR body says `Closes #N`.
2. The conductor splits work by file ownership, as `T3CODE.md` says.
3. `mise exec -- bun run validate` passes before a lane hands back.
4. CI runs `validate`, `commits`, `secrets` and `journeys` on each PR.
5. The owner approves each merge. `bun run pr merge` merges once the checks
   are green.
6. A PR has a conventional title and an Intent, a Verification and a One-way
   doors section. Each piece of work ships as one PR, with no size limit.
7. A product or architecture choice gets a decision record.

The product-safety checks stay. We will not rebuild the tracker, auto-merge,
agent review, changesets, the factory, ratchets, risk tiers, the doctor, the
flaky quarantine or the docs-policing checks.

This supersedes [0001](./0001-allow-shrink-only-ratchets.md),
[0002](./0002-merge-most-prs-with-no-human.md),
[0005](./0005-the-owner-signs-off-what-cannot-be-paid-back.md) and
[0006](./0006-no-cap-on-the-blocking-checks.md). Record
[0003](./0003-a-pure-clutch-sync-takes-owner-findings-as-approved-upstream.md)
was already superseded by 0005.

## Consequences

The repository has one owner, and the process fits on one page. A useful
Clutch change is ported by hand, in a normal PR. A one-way change still names
itself in the PR's One-way doors section, and the owner approves it, as
[two-way and one-way doors](../../principles/two-way-doors.md) says. With no
ruleset on `main`, `pr merge` waiting on green checks is the merge gate.

**Revisit if:** a second person contributes, or the owner wants merges with no
approval.
