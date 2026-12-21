# How the agent company runs in T3 Code

The owner talks to one conductor thread on the desktop or the phone. The
conductor plans, splits, delegates, checks and asks the owner to merge. It
writes code only when a piece is too small to hand off. Lanes do the work.

The repository rules still come first: [AGENTS.md](./AGENTS.md) and the
[deliver skill](./.agents/skills/deliver/SKILL.md). This page adds who does
what, how lanes run, and the owner's gates.

## Tasks

Tasks live in [GitHub Issues](https://github.com/eggdev/eggers-dev/issues).
The repository is public, so an issue holds facts and no secrets. The conductor
files and links them with the T3 issue tools (`create_issue`, `link_issue`,
`set_issue_state`), or with `gh issue create`. A lane's PR body says
`Closes #N`, and GitHub closes the issue when the PR merges.

## Org chart

| Seat         | Model and effort                                                   | Takes                                                            |
| ------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Conductor    | Gemini Pro Orchestrator or Gemini 4 Neon (`antigravity`)           | Plan, split by file ownership, briefs, synthesis, merge requests |
| Builder      | Gemini 4 Neon (`antigravity`, high) or GPT-6.2 Sol (`codex`, high) | Multi-file feature slices, deploy work                           |
| Fast builder | GPT-6.1 Terra (`codex`, high) or Muse Glimmer 1.5 (`qwen`)         | Slices with a clear spec and a pattern to copy                   |
| Deep work    | GPT-6.2 Sol or GPT-6.3 Astra (`codex`, high/xhigh)                 | Hard bugs, concurrency, and architecture work                    |
| Review       | GPT-6.3 Astra (`codex`, high/xhigh; ultra for final sign-off)      | Independent cross-vendor PR review and final sign-off            |
| Chores       | Muse Glimmer 1.5 (`qwen`, Spark Local) or GPT-6 Luna (`codex`)     | Search, doc fixes, renames, issue upkeep, small bounded edits    |
| Council      | Gemini 4 Neon + GPT-6.3 Astra + Muse Glimmer 1.5                   | Three-provider council review and cross-provider quota failover  |

Use xhigh or ultra only for the hard bug or the final check. Do not use Claude (`claudeAgent` is retired).

## One brief per lane

The conductor starts each lane with `delegate_task`: async, `isolation:
worktree`, and the target model named. A brief always has these parts:

- **OWNS**: the paths that only this lane edits.
- **MUST NOT TOUCH**: the paths that other lanes own.
- **DONE MEANS**: the commands that pass, such as `mise exec -- bun run validate`.
- **HANDS BACK TO**: the conductor, with DONE, WAITING and FAILED.

Two lanes never own one file. When they must both change it, the second waits
for the first merge.

Split the work by the files each issue changes, not by topic. Put issues that
depend on each other in one lane, in order. Three lanes is a good start: more
lanes mean more rebases on `main`. Keep the rules the same in every brief, and
change only the issues, the boundaries and the design notes.

## Steer the lanes

- Answer a lane's question in one message, with the decision and its reason.
- Send new work as a follow-up brief with the same rules. Name the issues, and
  say what the new brief replaces.
- To hold a PR, say so plainly: "Open the PR, but do not merge it."
- Do not poll a lane. Each lane reports when it finishes or when it is blocked.
- A lane does not ask the owner. It puts the owner's decisions at the end of
  its reply, and picks a default for a minor choice. The conductor collects
  them, asks the owner once, and relays each answer in the owner's words.

Each PR can pass CI alone and still break `main` together with another one.
Before a merge, a lane checks whether `main` moved since its last green run,
and when it did, rebases and waits for the new runs to pass. When `main` turns
red anyway, the conductor names one lane to fix it, and the other lanes stop
merging until it is green.

## Gates

- Each lane runs in its own worktree, with its own portless host and
  Durable Object data in `.data/`. See [worktrees](./docs/contributing/setup/worktrees.md).
- Nothing reaches `main` without a PR linked to its thread.
- Lanes push and open PRs. **Only the owner says merge.**
- The owner approves first: installs outside a package, merges, deletes,
  migrations on a shared database, deploys, and money.
- No agent reads or asks for a secret in chat. Secrets live in 1Password.

## Quality bar

- Tests pass in the lane's worktree. The report pastes the last 20 lines of
  `bun run validate`, not a summary.
- A lane opens the preview itself: navigate, click, snapshot, evaluate.
- A lane watches its PR until its checks are green. GitHub Actions is off, so Local CI on the Linux box posts
  the checks: `validate`, `commits`, `secrets` and `journeys`. See
  [CI runners](./docs/contributing/setup/ci-runners.md#local-ci).
- Nobody says a test ran when it did not.

## When things fail

| Symptom                     | Action                                                       |
| --------------------------- | ------------------------------------------------------------ |
| The preview times out       | Retry once. Then run the journeys and take a screenshot.     |
| A lane runs past 25 minutes | Interrupt it, write a smaller brief, launch it again.        |
| Two lanes need one file     | The second waits for the first merge.                        |
| A vendor hits a usage limit | Move the slice to another vendor's builder.                  |
| A worker fails twice        | Escalate one tier: Glimmer to Neon/Terra, then to Sol/Astra. |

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

| When         | Task                                                                                    |
| ------------ | --------------------------------------------------------------------------------------- |
| Daily, 08:00 | Conductor triage: open PRs, failed checks, open issues                                  |
| Weekly, Mon  | Upkeep: `bun outdated`, `audit-prod` and a short `audit-codebase` pass, filed as issues |
