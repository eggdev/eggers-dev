# How the agent company runs in T3 Code

The owner talks to one conductor thread on the desktop or the phone. The
conductor plans, splits, delegates, checks and asks the owner to merge. It
writes code only when a piece is too small to hand off. Lanes do the work.

The repository rules still come first: [AGENTS.md](./AGENTS.md), the
[deliver skill](./.agents/skills/deliver/SKILL.md) and the
[run-lanes skill](./.agents/skills/run-lanes/SKILL.md). This page adds who
does what, and the owner's gates.

## Org chart

| Seat         | Model and effort                        | Takes                                                         |
| ------------ | --------------------------------------- | ------------------------------------------------------------- |
| Conductor    | Claude Opus 5.5, high                   | Plan, split by file ownership, briefs, review, merge requests |
| Builder      | Claude Opus 5.5, high                   | Multi-file feature slices, deploy work                        |
| Fast builder | GPT-6.1 Sol in Codex, high              | Slices with a clear spec and a pattern to copy                |
| Deep work    | Claude Fable 5.2, high (never max)      | Problems near 20 minutes of thought. Hands execution back     |
| Review       | GPT-6 Astra in Codex, ultra for reviews | Checks every PR that Sol ships, and the final check           |
| Chores       | Claude Haiku 5.5 or GPT-6 Luna, medium  | Doc fixes, renames, issue upkeep, sweeps                      |
| Not in use   | Gemini 4 Argon (Antigravity), Grok Bot  | Disabled in T3. Enable under Settings, then add them here     |

Use xhigh or max only for the hard bug or the final check.

## One brief per lane

The conductor starts each lane with `delegate_task`: async, `isolation:
worktree`, and the target model named. A brief always has these parts:

- **OWNS**: the paths that only this lane edits.
- **MUST NOT TOUCH**: the paths that other lanes own.
- **DONE MEANS**: the commands that pass, such as `mise exec -- bun run validate`.
- **HANDS BACK TO**: the conductor, with DONE, WAITING and FAILED.

Two lanes never own one file. When they must both change it, the second waits
for the first merge.

## Gates

- Each lane runs in its own worktree, with its own portless host and
  Durable Object data in `.data/`. See [worktrees](./docs/contributing/setup/worktrees.md).
- Nothing reaches `main` without a PR linked to its thread.
- Lanes push and open PRs. **Only the owner says merge.** `automerge` stays
  off in `clutch.yaml`.
- The owner approves first: installs outside a package, merges, deletes,
  migrations on a shared database, deploys, and money.
- No agent reads or asks for a secret in chat. Secrets live in 1Password.

## Quality bar

- Tests pass in the lane's worktree. The report pastes the last 20 lines of
  `bun run validate`, not a summary.
- A lane opens the preview itself: navigate, click, snapshot, evaluate.
- A lane watches its PR until checks are green and agent review has no
  blocking finding. GitHub Actions is off, so Local CI on the Linux box posts
  the checks: `validate`, `commits`, `secrets` and `journeys`. See
  [CI runners](./docs/contributing/setup/ci-runners.md#local-ci).
- Nobody says a test ran when it did not.

## When things fail

| Symptom                     | Action                                                   |
| --------------------------- | -------------------------------------------------------- |
| The preview times out       | Retry once. Then run the journeys and take a screenshot. |
| A lane runs past 25 minutes | Interrupt it, write a smaller brief, launch it again.    |
| Two lanes need one file     | The second waits for the first merge.                    |
| A vendor hits a usage limit | Move the slice to the other vendor's builder.            |
| A worker fails twice        | Escalate one seat: Sol to Opus, then Opus to Fable.      |

## Fleet

| Machine                 | Use                                   |
| ----------------------- | ------------------------------------- |
| Linux box (20 cores)    | All builds, lanes, tests and previews |
| Mac mini (linked in T3) | Safari and iOS checks only            |

Every machine runs T3 Code and joins with `npx t3 connect` over the relay.

## Inbox and schedule

Every report from the conductor has three parts: done, waiting, failed. The
owner settles what is done, snoozes what waits and steers what drifts.

Recurring work runs as T3 scheduled tasks, not as memory:

| When         | Task                                                            |
| ------------ | --------------------------------------------------------------- |
| Daily, 08:00 | Conductor triage: open PRs, failed checks, `clutch issues next` |
| Daily, 08:00 | `clutch worktree prune --dry-run`. The owner approves the prune |

Gardening (`gardening.yml`) and the digest (`weekly-digest.yml`) are GitHub
workflows. They run each Monday only while GitHub Actions is on.
