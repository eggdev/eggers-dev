# Task records and the ready queue

Tasks live in [GitHub Issues](https://github.com/eggdev/eggers-dev/issues). The
repository is public, so an issue holds facts and never credentials, personal
data or private logs. Local artifacts can be referenced by path. Keep the
delivery brief and evidence in the issue or its pull request. Do not create a
second status list in the repository.

File an issue with the T3 issue tools (`create_issue`, then `link_issue` to
attach it to the lane's thread) or with `gh issue create`. A pull request that
delivers it says `Closes #N` in its body, and GitHub closes the issue when the
pull request merges.

## State follows evidence

| State | Enter when | Leave when |
| --- | --- | --- |
| Idea | Outcome or a material product decision is unresolved | The brief is settled and dependencies are named |
| Ready | Scope, criteria, destination and execution permission are settled; dependencies are satisfied | An agent claims it and records its session and checkout |
| Active | One owner is working the task | It reaches its destination, needs review, or cannot proceed |
| Blocked | A named dependency, failed recovery or unavailable capability prevents progress | The prerequisite is satisfied and an agent resumes |
| Review | The next step requires owner judgment or approval; preparatory work is complete | The owner responds or the task is returned for correction |
| Done | Required criteria and the agreed destination have evidence | New evidence requires follow-up or reopening |

An open issue is Idea or Ready. An issue linked to a lane's thread is Active. A
comment on the issue records Blocked or Review, with the unblock condition or
the question. A closed issue is Done: for a task that ends in a pull request,
the merge closes it through `Closes #N`.

A preview task can be done when the working preview is verified. A release
task is not done at preview or PR. A required device check that cannot run
leaves the task blocked; a check reserved for the owner leaves it in review.
"Ready for you to inspect" does not add an approval gate. If the local result
is the agreed destination and no decision remains, close it and hand it over.

List ready tasks with `gh issue list` or the T3 `list_issues` tool. Follow the
owner's order. Confirm that no other session owns a task before claiming it: a
linked thread is a coordination signal, not an atomic lock.

Queue execution needs an explicit scope, such as "work these three issues
through PR creation." Each task still carries its own external-action
permissions. An agent cannot authorize new work by marking its own idea ready.
For a blocked task, record the unblock condition before taking other already
authorized work. Without queue authorization, finish or hand back the one task.

## Record format

Create only the sections the task needs. Keep criterion IDs stable so a review
can refer to C1 without repeating the brief. The example is a shape to fill,
not a request to ask the owner about each field.

```md
## Goal
<Who can do what after delivery, scope and exclusions.>

## Context
<What is in place, what is missing, and where it was found.>

## Acceptance
- C1: <observable result, platform, role and data condition>
- C2: <observable result>

## References and decisions
- <Approved prototype or decision; interactions to preserve.>
- <Decision, reason and source. Mark unresolved decisions explicitly.>

## Dependencies
- <Prerequisite issue, whether satisfied, and how to check it; or none.>

## Verify
<The commands or journeys that prove it.>
```

Evidence goes in the pull request's Verification section. When work stops
before a pull request, comment on the issue with the revision, the last
completed action, the next action and any blocker.

## Pending work outside an active turn

Save operation IDs and use a supported host watcher for CI or a build. When
explicitly asked to run a persistent queue, use the host's scheduler or task
orchestration and retain its identifiers. Without that capability, state the
next resume action. Markdown and skills do not execute while the agent is idle.
