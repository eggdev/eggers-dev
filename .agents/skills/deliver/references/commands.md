# Commands

Each step of delivery has one repeatable command. Use it instead of a raw `gh`
or `git` sequence, so every session does the same thing. Run each one through
`mise exec --`, so the pinned tools run. `bun run pr --help` prints the pull
request commands.

## Start work

| Command                                              | Use it when                                                                     | It replaces                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------- |
| `gh issue list`                                      | You need the next open issue.                                                   | Guessing what is open.                         |
| `gh issue create --title <title> --body-file <file>` | You file a new issue. The repository is public, so write facts and no secrets.  | A note that the next session never reads.      |
| `git worktree add <path> -b <branch> origin/main`    | You start a task beside other work in this repository. See [worktrees](../../../../docs/contributing/setup/worktrees.md). | Sharing one checkout between two tasks.        |

## Check

| Command                      | Use it when                                                              | It replaces                                                |
| ---------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `bun run validate`           | Before each push and before you say "done".                              | Running checks one by one.                                 |
| `bun run validate --changed` | While you work, to check only what the change affects.                   | Waiting for the full `validate` after each edit.           |
| `bun run visual pull <pr>`   | The `journeys` check failed on screenshots that you changed on purpose.  | Rendering baselines on your machine, which never match CI. |

`validate` prints the output of each failed task inline, so read it there.

## The pull request loop

See [pull requests](./pull-requests.md) for the rules behind each one. The
session that opened the PR takes it to green, and then merges it, itself.

| Command                                              | Use it when                                                  | It replaces                                 |
| ---------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------- |
| `bun run pr open --title <title> --body-file <file>` | You open a PR, or push to one. Add `--force` after a rebase. | `git push` and `gh pr create`.              |
| `bun run pr status <number>`                         | Before each decision about the PR.                           | `gh pr checks` and reading the merge state. |
| `bun run pr wait <number>`                           | After a push, to wait for the checks.                        | A `gh pr checks --watch` or `sleep` loop.   |
| `bun run pr failures <number>`                       | A check failed.                                              | Digging in `gh run view --log`.             |
| `bun run pr merge <number>`                          | The owner approved and the checks are green.                 | `gh pr merge` after checking by hand.       |

## Deploy

A merge to the default branch ships by deploying, not by a version. See
[deploy](../../../../docs/contributing/setup/deploy.md).

## Do not hand-roll

- A loop of `gh pr checks` or `sleep`. Use `pr wait`.
- Digging in `gh run view --log`. Use `pr failures`.
- `gh pr merge`. Use `pr merge`, which waits for green checks first.

The agent shell hook prints a hint when a session runs one of these `gh`
commands. It never blocks the command.
