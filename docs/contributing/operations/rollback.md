# Rollback

What to do when a deploy breaks production. When stored data is wrong, a code
rollback does not fix it. Use the data recovery runbook from the
[operations map](./index.md).

## 1. Decide fast

Find the bad commit SHA. The deploy log, the error tracker release and the
health endpoint each show it.

| Symptom                                    | First action                                      |
| ------------------------------------------ | ------------------------------------------------- |
| Health check fails on one service          | Path A on that service, if the safety checks pass |
| Errors rise after a deploy, health is good | Compare the release SHA and the health SHA        |
| Only the UI is bad                         | Path A on the web service                         |
| The deploy changed stored data or a secret | Path B                                            |

<!-- kickoff: Replace the rows with the symptoms for this deployment. Name each service and the health URL that shows its SHA. -->

## 2. Choose the path

| Path                 | What it does                                           | Time         |
| -------------------- | ------------------------------------------------------ | ------------ |
| A: platform rollback | The host serves a version it already stores            | Minutes      |
| B: forward fix       | A revert or fix PR merges and the deploy workflow runs | One CI cycle |

Path A is safe only when all of these are true:

- Each migration in the bad deploy is additive: a new table, a new nullable
  column or a new index. The old code ignores it.
- No secret rotated in the same window. Old code with a new key can end all
  sessions or make encrypted data unreadable.
- The host can restore the version. Some hosts refuse a rollback across a
  storage or binding change.

If one is false, use Path B. Migrations only move forward. See
[two-way and one-way doors](../../principles/two-way-doors.md).

## 3. Path A: platform rollback

1. Freeze merges to the main branch. A new merge queues a deploy that replaces
   the rollback.
2. Never cancel a running deploy. A cancel can stop between a migration and the
   code that needs it. Wait for it to finish, then roll back from the live
   versions.
3. List the versions of each service and pick the target version ID.
4. Roll back callers before callees. A new caller that calls an old callee
   fails. Start with the public service.
5. Check health after each service. Do not wait for the end.
6. Keep the freeze until Path B lands the same code on the main branch.

<!-- kickoff: The commands to list versions, roll back one service and read its health, and the rollback order of the services. -->

## 4. Path B: forward fix

1. Open a revert PR or a fix PR against the main branch. See
   [revert a merged pull request](#revert-a-merged-pull-request).
2. Merge it when CI passes.
3. Watch the deploy workflow until it ends.
4. Check that health reports the new SHA.

To put a known-good commit live, make it the head of the main branch. Do not
deploy an old SHA by hand.

### Revert a merged pull request

Revert the merge commit on a branch, and open a pull request:

```sh
git switch -c revert/<number> origin/main
git revert -m 1 <merge commit>
```

Title it `revert: <original title>`, cut to one 72-character line, and link the
original PR in the body. Take it through the checks and merge it like any
other PR. When a later change touches the same lines, the revert conflicts, so
fix forward instead.

The session that merged a PR owns `main` after it. When CI fails on the merge
commit, rerun the failed jobs once, so a flaky test reverts nothing. When the
rerun fails too, revert the PR or fix forward.

#### After a failed production proof

The [Deploy workflow](../../../.github/workflows/deploy.yml) runs the core
journeys on production after each deploy. `tools/deploy.ts prove` runs them once
more on a failure, so one flaky run reverts nothing. After a second failure, the
deploy is red, and the job applies the same rules to the deployed commit:

1. It finds the merged PR. A release commit blames the merge before it.
2. When auto-merge merged that PR, or it is an agent's PR, the job starts its
   revert as above. It asks no one.
3. A revert that already started is left alone. It asks no one again.

The job asks the owner one `needs-owner` question in each of these cases. The
question says why no revert started.

- A person merged the PR.
- The PR is itself a revert: a `revert/<number>` branch, or a title that starts
  with "revert". A second revert would loop.
- The commit is not the merge of a PR.
- The last finished deploy before it failed. Production was already broken, so
  no single PR broke it.
- The revert could not start, such as when a GitHub call failed.

The revert PR merges as the revert section above says. Its merge deploys like
any other, and the core journeys run on production again. When that proof fails
too, the job asks the owner, because the PR is a revert.

When `main` is red after a merge, the session drives the revert or fix PR to
the merge before it reports the task.

## 5. After any rollback

1. Check health and the error rate on each service that moved.
2. Confirm that new errors attach to the restored release.
3. Tell the [owner](../project-intent.md#owner) what broke and what you did.
4. Open an issue for each leftover.

## 6. Rehearsal

Rehearse once before launch and once each quarter. Do not roll back during a
rehearsal.

- [ ] Your token has the permission to roll back each service.
- [ ] The account ID is the production account.
- [ ] You can list the versions of each service and record the live version ID.
- [ ] The health SHA of each service matches the main branch head.
- [ ] You can find each secret that a check needs without a chat or an issue.
- [ ] The last deploy passes the Path A safety checks.

## Related

- [Secret rotation](./secret-rotation.md)
- [Fail loudly in the right module](../../principles/fail-loudly.md)
