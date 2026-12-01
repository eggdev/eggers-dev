# Harness engineering

This repository uses an agent-first workflow. This guide explains how to turn
each change into a durable improvement.

## Core mindset

- Humans steer outcomes. Agents do the implementation.
- Human attention is the scarce resource. Spend it on decisions, not on
  reviews that a check can do.
- Repository-local knowledge is the source of truth. If knowledge is only in a
  chat thread or a memory, assume it will be lost.
- A lint rule, type or check outranks a should-list.

## The loop

Run this loop for features, fixes and refactors:

1. Extract the delivery brief and acceptance criteria from the request.
2. Implement, exercise the changed behavior and review the result.
3. Fix confirmed defects, recheck their behavior and run
   `mise exec -- bun run validate`.
4. Continue through the authorized destination and verify that it succeeded.
5. Capture learning and promote repeated guidance into mechanical enforcement.

Follow [delivery](./delivery.md) for task ownership, skill selection, evidence
and resuming work. See [checks](./setup/checks.md) for the required suites.

## Promote learning into enforcement

When a mistake repeats, encode it in the strongest cheap guardrail that works.

1. **Lint, types or checks** when the violation is local and cheap to reject.
   Put the why in the checker message.
2. **Tests** when the failure is behavioral and a checker would guess.
3. **Scripts** when the workflow has many steps and a command can own it.
4. **Docs** describe how the system works and point at the check or test.
   Prose-only rules come last, and only when a cheap checker is not possible.

Add a static rule only when a reviewer can see the violation in the file
without reasoning about later readers, early returns or other functions. If
catching it needs that kind of reasoning, skip the rule and describe the
failure mode.

If reviewers repeat the same comment twice, encode it.

## Make failures teach the fix

A failure message is the first doc an agent reads. Each check, lint rule and
test helper prints:

- The file and line, or the name of the thing that is wrong.
- The fix, as an action: "Add `id: build` to the step", not "invalid reference".
- A link to the page that owns the rule, for the why.

A message that names only the problem costs a round trip to find the fix. See
[checks](./setup/checks.md#checks).

## Agent hooks

Claude Code and Codex run the same hook scripts while an agent works. The
scripts are in `.agents/hooks/`, and their logic is in `tools/agent-hooks/`.
`.claude/settings.json` and `.codex/hooks.json` call them.

| Hook                | Runs                                            | Does                                                                                                                                                                                                                              |
| ------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `guard-dev-servers` | Before a shell command or a simulator tool call | Refuses a command that starts a dev server, a simulator or a native build directly. Hints at the `bun run pr` command that replaces a raw `gh pr checks`, `gh pr merge`, `gh stack merge` or `gh run view --log`, and lets it run |
| `after-edit`        | After an edit                                   | Lints the edited files, and sends each problem back to the agent                                                                                                                                                                  |
| `end-of-turn`       | When the agent ends its turn                    | Runs the typecheck, the lint and the repository checks on a changed tree                                                                                                                                                          |

The end-of-turn hook prints nothing when the checks pass. On a failure, the
agent continues and fixes it. A turn that the hook already continued ends,
so the hook never loops.

Codex runs a project hook only after you trust it. Open `/hooks` in Codex,
and trust each hook once.

`check-agent-hooks` fails when the two configs run different hooks.

## Escape hatches

A file that configures a check, a lint rule, a budget, a test rule or an agent
hook is a guardrail. A loosened guardrail lets drift in, so a change that
loosens one says so in its PR body, and the owner reviews it. A change that
makes one stronger merges like any other.

Each escape hatch lives in a file, so the review sees it:

| Escape hatch                                                                                      | Where it lives                                                                                     |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| An override that turns a lint rule off                                                            | `oxlint.config.ts`                                                                                 |
| A raised file-size budget                                                                         | `tools/file-size-budgets.json`                                                                     |
| A screenshot baseline replaced with CI's shot                                                     | `bun run visual pull`, which rewrites `__screenshots__/*.png`; the PR body gives the reason        |
| Pixel noise a screenshot may show without a baseline change                                       | `maxDiffPixelRatio` in `packages/journeys/testing/visual.ts`: 0.1% of the pixels                   |
| A core journey failure state that the product does not have                                       | `clutch.yaml`, `coreJourneys.<name>.without`, with a reason for each one                           |
| A file that the PR size limit does not count: lockfiles, screenshots, the snapshot of a migration | `tools/check-scope.ts`, `alwaysExcluded`                                                           |
| A knip ignore or entry                                                                            | `knip.jsonc`                                                                                       |
| An import exception                                                                               | `primitives.yaml`, `exceptions`                                                                    |
| A transaction-safe service                                                                        | `primitives.yaml`, `transactionSafe`                                                               |
| A dependency override                                                                             | `tools/dependency-overrides.yaml`                                                                  |
| Files whose change alone skips the SAST scan                                                      | `.github/workflows/sast.yml`, the Skip a docs-only pull request step                               |
| A zizmor finding the owner accepted                                                               | `# zizmor: ignore[<audit>]` in the workflow                                                        |
| A flaky test or journey screenshot kept out of the blocking runs                                  | `tools/flaky-tests.json`, with an issue and an expiry                                              |
| A branch that a workflow pushes with no Git hook                                                  | The install with `--ignore-scripts`, or `core.hooksPath` in the push step, in `.github/workflows/` |
| A Semgrep false positive                                                                          | `nosemgrep: rule-id -- reason` on the line, which `check-suppressions` enforces                    |
| A Semgrep rule off for the whole repository                                                       | `sast.yml`, `--exclude-rule`                                                                       |
| Files kept out of the PR size count                                                               | `clutch.yaml`, `pr_size.exclude`                                                                   |
| Which app a web journey drives, with several web apps                                             | `clutch.yaml`, `journeys.webApp`                                                                   |
| The iOS lane of CI, which is off until a repository turns it on                                   | `.github/workflows/ci.yml`, the `if` of `native-ios`: the variable `CLUTCH_IOS_LANE`               |

The value of `CLUTCH_IOS_LANE` is a GitHub setting, not a file. The review sees a
change to the `if`, and it does not see a change to the value.

## Working agreements

- Keep changes scoped. Split large work into smaller steps.
- Put the verification commands you ran in the PR description.
- Update docs in the same change when a workflow or constraint shifts.
- Document when to use a new pattern in the change that adds it.
- Turn on a new rule everywhere at once. Fix each violation in the same change,
  or in a few short sessions before the rule merges.
- On request, the [`pr-recap`](../../.agents/skills/pr-recap/SKILL.md)
  skill writes a PR recap block: the primitives touched, the risk and a diagram.

## Keep docs from drifting

The checks in `tools/` catch most drift on each change. They find:

- missing file references
- enforcement claims that name no real check
- decision record numbering
- the `AGENTS.md` budget
- workflow references
- undocumented dependency overrides

A reviewer holds the rules that no check catches yet. When a rule repeats in
review, turn it into a check.

Record follow-up work as an issue. Leftovers from a migration follow
[delete what is off the common path](../principles/delete-off-the-common-path.md).
Remove them in the same change when safe. Otherwise, open an issue with the
[cleanup form](../../.github/ISSUE_TEMPLATE/cleanup.yml). Its "Ready when"
field is a criterion that a person can prove true or false. A code comment is
never the only record of a leftover. Report a bug with the
[bug form](../../.github/ISSUE_TEMPLATE/bug.yml), one bug in each issue.

## References

- OpenAI Engineering, "Harness engineering: leveraging Codex in an agent-first
  world" https://openai.com/index/harness-engineering/
