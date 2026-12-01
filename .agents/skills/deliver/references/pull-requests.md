# Pull requests

`bun run pr` is a thin layer over `gh` in
[`tools/github/pr.ts`](../../../../tools/github/pr.ts). Run it through
`mise exec --`, so the pinned `gh` runs. `bun run pr --help` prints its
commands.

## Open a pull request

1. Branch from the latest `origin/main`, with a short conventional name such
   as `fix/job-screen-shift`.
2. Write the body to a file. Fill every section of
   `.github/pull_request_template.md`: Intent, Verification and One-way doors.
   Say `Closes #N` for each issue the PR delivers, so GitHub closes it on the
   merge.
3. Run `mise exec -- bun run validate`, and fix what it reports.
4. Open it:

   ```sh
   mise exec -- bun run pr open --title "<conventional title>" --body-file <file>
   ```

`open` refuses a title that is not a conventional commit. It pushes the
branch, which runs the pre-push hook, then opens the PR against the default
branch. When the branch already has a PR, it sets that PR's body instead. Run
it again after each push of new commits. After a rebase of your own branch,
add `--force`, which pushes with a lease.

Keep each PR under the size limit: `check-scope` fails a PR that adds more
than `pr_size.max` lines of `clutch.yaml`. Deleted lines do not count. Split a
larger change.

## Follow a pull request to green

Between open and merge, the session that opened the PR stays with it. It
answers each review comment, fixes what needs a fix, and reruns a flaky check
once before it debugs it. No workflow or schedule does this for the session.
In T3, the session watches the PR, and each change to its checks or reviews
wakes it. Elsewhere, `pr wait` blocks until the checks finish.

| Command                                    | When to use it                                                                                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run pr status <number> [--json]`      | Before each decision. It shows the checks, the required checks, the review decision and the mergeable state at the head commit.                                                                    |
| `bun run pr wait <number> [--timeout 30m]` | After a push. It waits until no check is pending and GitHub shows the commit that the checkout has, then prints the status. It exits 0 when the PR is ready, 1 when it is not, and 2 at the timeout. |
| `bun run pr failures <number>`             | When a check failed. It prints the failed step of each job, and the output of each failed Nx task, without ANSI codes.                                                                              |

When GitHub reports the PR as conflicting, rebase on `origin/main`, run
`validate`, and run `open --force`.

## Merge

The owner approves each merge. Once the owner has, and the checks are green,
the session that built the PR merges it:

```sh
mise exec -- bun run pr merge <number>
```

`merge` refuses while GitHub reports that the PR needs a review or has changes
requested, and it names the reviewer. Then it waits for the checks, refuses a
PR with a failed check, and merges with a merge commit. It prints the merge
commit.

The session that merged a PR owns `main` after it. When CI fails on `main`,
see [rollback](../../../../docs/contributing/operations/rollback.md#revert-a-merged-pull-request).
