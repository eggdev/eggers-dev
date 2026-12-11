# Journey: the owner imports mined work

The owner mines an old git repository with an AI agent. The agent writes a
structured "bank-import" block. The owner pastes the block into the studio,
reads a preview with a tick for each item, and presses Add. The studio writes
each ticked item into the knowledge bank exactly as the block says. No model
runs, and nothing is reworded. Afterwards the owner edits the lines in the
studio as usual.

| Question      | Answer                                                                                                                                                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User          | The owner, in the studio                                                                                                                                                                                                         |
| Arrives from  | "Import" in the header of the knowledge bank, or beside "Add a project" on a role                                                                                                                                                |
| Goal          | Years of past work in the bank in minutes, in the words the owner checked                                                                                                                                                        |
| Features      | Knowledge bank                                                                                                                                                                                                                   |
| Proves        | An imported item reaches the bank word for word, and an item with a problem never does                                                                                                                                           |
| Messages sent | None                                                                                                                                                                                                                             |
| Needs         | The bank's commands on the sync socket, and the checks of `packages/bank/contract/`                                                                                                                                              |
| Mining tools  | In-Studio GitHub miner (`POST /studio/bank-mine` on `/studio/bank/import`) and local offline skills `.agents/skills/repo-resume-miner/SKILL.md` and `.agents/skills/resume-evidence/SKILL.md` backed by `tools/repo-evidence.ts` |

## The block, version 1

The mining prompt writes this exact shape. It is the contract between the
prompt and the studio.

```json
{
  "version": 1,
  "source": "a label for the repo",
  "role": {
    "kind": "job",
    "employer": "",
    "legalName": "",
    "website": "",
    "title": "",
    "standardTitle": "",
    "location": "",
    "start": "YYYY-MM",
    "end": "YYYY-MM or empty for current",
    "private": false
  },
  "projects": [
    {
      "name": "",
      "context": "",
      "action": "",
      "result": "",
      "learning": "",
      "teamSize": "",
      "partners": "",
      "reach": "",
      "private": false,
      "technologies": ["PostgreSQL", "Kafka"],
      "facts": [{ "text": "", "private": false, "tier": "bank", "question": "" }]
    }
  ],
  "education": [
    {
      "school": "",
      "degree": "",
      "field": "",
      "start": "",
      "end": "",
      "honors": "",
      "private": false
    }
  ],
  "certifications": [
    { "name": "", "issuer": "", "year": "", "expires": "", "link": "", "private": false }
  ]
}
```

- `version` must be `1`. Any other version, or none, is refused with one
  plain sentence, and nothing is read.
- `role` may be `null` or absent: the projects then belong to no employer.
  `education` and `certifications` may be absent.
- `role.kind` is `"job"`, a time of work at an employer, or `"side"`, a side
  project of the owner's own, such as a personal app. A missing `kind` is
  `"job"`. Any other value is a problem on the role: "The kind is "hobby".
  Write "job" for work at an employer, or "side" for a side project of your
  own." A side role uses the fields of a role: `employer` is the side
  project's name, `title` is the owner's part, such as "Creator", `website`
  is its whole public link with its path and query (a job keeps only the
  origin), and `start` and `end` are its months, such as the
  months of the repository's commits. Its `legalName`, `standardTitle` and
  `location` may stay empty with no problem and no hint. A side role with no
  name says "Write the name of the side project.", and its months say "the
  month the side project started" and "the month it ended".
- A text field left out is ''. A `private` left out is `false`. A `tier`
  left out is `bank`. Unknown keys are ignored.
- `tier` is `bank`, a fact for the bank, or `bank+question`, a fact that waits
  on the owner's answer to its `question`.
- An `end` of '' means the owner works there now. The mining prompt writes
  `"confirm"` when it cannot tell the month the owner left. The studio
  refuses that, and any other end that is not `YYYY-MM`, with "Put in the
  month you left, as YYYY-MM, or leave it empty if you still work there."
- The block may be pasted bare, or inside its ` ```bank-import ` or
  ` ```json ` fence, with prose around it, as the agent's markdown file
  holds it. A text that parses as JSON is read as it is. Otherwise a fence
  opens and closes only on a line of its own, so three backticks inside a
  sentence of the block never end it.

## Screens

1. **Import.** On the bank, "Import" sits in the header beside "Add a role".
   On a role, it sits beside "Add a project". It opens `/studio/bank/import`,
   with `?role=<id>` from a role. The screen has one field, "Bank-import
   block", at 16 px, and "Check". Cmd+Enter or Ctrl+Enter in the field checks
   it too. A text that is not a block of version 1 shows its one problem
   under the field.
2. **Preview.** Each item shows as the bank will store it, with a tick: the
   role, each project with its parts, its scope, its technologies and its
   facts, and each school and certification. A fact with tier
   `bank+question` arrives unticked, with its question under it. An item
   that the bank holds already arrives unticked, with what it found (see
   "What the bank holds already"), and the owner can tick it to add it
   anyway. The writing
   coach's checks (`roleChecks` and `projectChecks` of
   `packages/bank/contract/coach.ts`) show on the role and each project as
   hints. They block nothing.
3. **Problems.** An item with a problem shows the problem and cannot be
   ticked. While the role has a problem, its projects cannot be ticked
   either, since they would lose their role, and each says "Fix the role
   first". The owner fixes the pasted text and presses Check again. The
   preview has no inline editing. A change to the text hides the preview
   until the next Check.
4. **Ticks.** Unticking a project unticks its facts and technologies, and
   ticking it again ticks their defaults. A new role works the same way for
   its projects.
5. **Add.** The one primary button counts what it adds, such as "Add 1 role,
   3 projects, 14 facts, 6 technologies". Add builds the plan again on the
   bank as it is then. When the role the projects go to, the match, a
   project of the same name, or a fact, school or certification that the
   bank holds changed since Check, it shows the new preview, says the bank
   changed, and waits for another press.
6. **Report.** Add opens the new or matched role, or the bank when the
   block has no role, with a report. An item whose transactions the server
   has not answered shows under "Sending…". Once the server answered, an
   item in the bank shows under "Added", and any other under "Not added". "Try again" runs only the items
   that are not added, and "Back to the import" opens the pasted text. When
   the role of the report is not in the bank, such as one that the server
   refused, the report shows on the bank and on the screen that says the
   role is not found. Text pasted for a role that is gone opens as an import into the bank,
   with a note that the role is gone.
7. **Memory.** The pasted text and the last report stay in memory while the
   session lasts. They are never saved on the device, and the end of a
   session drops them (`afterSessionEnded` in `apps/app/lib/server.ts` and
   `server.native.ts`).

## Rules

- **Validate first.** `readImport` in `packages/bank/contract/import.ts`
  reads the block, and the checks in `contract/import-items.ts` check each
  item with the bank's own rules before anything is written: the limits of
  `contract/limits.ts`, `YYYY-MM` months and the end not before the start
  (`datesProblem`), the website (`websiteOf`), the year (`yearProblem`) and
  the link of a certification (`linkOf`), and the name of a technology
  (`technologyOf`). A certification's link is checked again with `https://`
  before it, against the limit of the command. An employer, a project name, a fact's text, a school and a
  certification's name may not be empty. A technology listed twice in one
  project keeps its first one.
- **Exactly as written.** No text is trimmed or reworded. The website is
  stored as its `https://` origin and a certification's link whole, as the
  forms store them. A technology takes its catalog name, such as PostgreSQL
  for "postgres", as one that the owner types does.
- **Matching on the bank.** A role of the same `kind`, with the same
  employer, in any case and with any spaces, and the same `start` as a role
  in the bank is that role. When no role has that start, a role of the same
  kind and employer whose months overlap the block's role by more than one
  month is that role, since a resume may put the start a month off. An
  empty `end` runs to now. A promotion that starts in the month the last
  title ended shares only that month, so each title stays its own role. A
  side role never matches a job, and a job never matches a side role. A
  role that a device saved before kinds is a job. Its projects go there, the
  role stays as it is, and the preview says "Adds to your existing role at
  …", or "Adds to your existing side project …". A role matched by overlap
  also says the block's months and the months the bank keeps.
  `matchingRoles` in `contract/import-plan.ts` finds them. When more than
  one role matches, the studio picks none: the role cannot be ticked, and
  its projects say to import from the screen of the role the owner means.
- **A project of the same name.** A project whose name, in any case,
  spacing and punctuation, is already under the role the projects go to
  arrives unticked, with "A project with this name exists". The owner can
  tick it to add it anyway. With no role in the block, the projects of no
  employer count.
- **What the bank holds already.** `contract/import-duplicates.ts` finds
  it, and each item it finds arrives unticked, so nothing goes in twice
  unless the owner ticks it:
  - A fact that says the same as a fact anywhere in the bank: under any
    role or project, of no employer, private, or a fact of the agent stats.
    Two facts say the same when their texts are equal in any case, spacing
    and punctuation, or when they have the same numbers and most of the same
    words: at least 60% of the words of both (Jaccard), and at least 80% of
    the shorter one's, leaving out words such as "the" and "by". So "Cut
    costs 30%" and "Cut costs 40%" are two facts, and "1,000" is "1000". The
    preview says "Already in your bank: “…” (the project)". A fact that
    says the same as one earlier in the block arrives unticked too, with
    "Also earlier in this block".
  - A school with the same school and degree, or a certification with the
    same name and issuer, in any case, spacing and punctuation, says
    "Already in your bank". A certification with no issuer, in the block or
    in the bank, matches by its name.
  - A technology is never in the way: one that the bank has on other
    projects goes on a new project as usual.
- **On a role.** The projects go to that role. The block's role, schools and
  certifications are left out, and the preview says so.
- **Commands.** `runImport` in `contract/import-run.ts` runs the bank's own
  commands as the owner through the sync engine, as the forms and the Home
  chat do: `bank/add-role`, `bank/add-project`, `bank/add-fact`,
  `bank/add-technology`, `bank/add-education` and `bank/add-certification`.
  A private item goes in with `private: true` on its add, so the server
  writes it "Private" in the transaction that adds it, and no public read
  ever sees it. A
  technology that the owner imports is confirmed, as `bank/add-technology`
  stores each one the owner adds. The server checks each command again.
- **Order.** The commands run in the order of the block: the role, each
  project with its facts and then its technologies, each school and each
  certification. A parent orders its records by the time they were added,
  then by ID, and the server can stamp one time on all of them. So the first
  record takes an ID that the object pool makes, and each later one takes
  that ID and its number, such as `<id>-007`. The facts and the projects keep
  the order of the block. The number follows a `-`, never a `.`, so the ID of
  a project stays a plain address segment.
- **A refused step.** A step whose parent did not go in does not run. When
  the pool refuses the first add, nothing runs. The report lists each item
  that is not in the bank.
- **A retry adds nothing twice.** The report keeps the steps of the Add,
  with their IDs and parents. `retryImport` runs them again, and a step
  whose record the bank holds counts as done. When the pool refused the
  first add, no ID was made, so a retry asks the pool for a new one and
  builds the steps again on it: no retry sends an empty ID or parent. So a fact that failed goes in under the project that went in before it, and no
  project, school or certification goes in twice.

## In-Studio GitHub mining

The import screen also includes a **Mine from GitHub** form (`MineGithubCard` in `features/studio/components/import-github-form.tsx`) so the owner can mine a repository without leaving the studio or copy/pasting JSON.

- **Owner-only route.** `POST /studio/bank-mine` (`bank/mine-github` in `packages/bank/contract/import-route.ts`) requires the signed-in owner's Cloudflare Access session (`Actors.fromHeaders`), never a visitor or machine service token.
- **Deterministic GitHub collection.** `GithubSourceLive` (`packages/bank/service/github-source.ts`) validates `owner/repo` slugs against `api.github.com`, skips all secret paths (`isGithubSecretPath`), samples recent commits (with optional `author` filter), and fetches up to 8 high-signal non-secret files (README, root/workspace manifests, CI, infra). Public repositories work immediately; configuring the optional `GITHUB_TOKEN` Worker secret enables private repositories.
- **Two-pass cheap-model extraction.** `mineGithubRepository` (`packages/bank/service/github-mine.ts`) builds a compact 4–8 KB evidence digest, plans 1–4 projects in Pass 1, and extracts STAR parts, manifest-verified technologies, and grounded facts per project in Pass 2 using the studio's configured `Model` (prompt-cached digest, Claude-safe schemas without `maxItems`).
- **Deterministic hygiene & zero blind writes.** `packages/bank/service/github-hygiene.ts` strips ticket keys and PR numbers, drops raw commit-count or secret-path lines, verifies technologies against repo manifests, and validates the assembled `version: 1` block via `readImport`. Nothing is written to the bank until the owner reviews Preview & Tick and presses Add.

## The machine import

An agent on the owner's machine can import blocks without the screen.
`tools/bank-import.ts <file>` sends each ` ```bank-import ` fence of a
markdown file, or one bare block, in turn to `POST /studio/bank-import`, the
route `bank/import-block`, with the Cloudflare Access service token of the
scope `bank-import` (see
[the bank import token](../setup/deploy.md#the-bank-import-token)).

| Command                                                                                | What it does                                   |
| -------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `op-env-run bank-import -- mise exec -- bun tools/bank-import.ts --list-roles`         | Prints every role with its ID                  |
| `op-env-run bank-import -- mise exec -- bun tools/bank-import.ts mined.md --dry-run`   | Prints what each block would add, adds nothing |
| `op-env-run bank-import -- mise exec -- bun tools/bank-import.ts mined.md --role <id>` | Imports onto that role, as `?role=` does       |

- **The screen's plan.** The body is `{ "text", "roleId"?, "dryRun"? }`.
  `importBankBlock` in `packages/bank/service/bank-import.ts` reads the block
  with `readImport`, previews it with `previewImport` on the bank as it is,
  with its schools and certifications, and takes `defaultTicks`. So every
  rule above holds: a fact, school, certification or project that the bank
  holds already, a fact that waits on its question, and an item with a
  problem stay out. There is no way to tick one in; the owner adds it on the
  screen.
- **The bank's own commands.** The steps of `importSteps` run through the
  server half of `bank/add-role`, `add-project`, `add-fact`,
  `add-technology`, `add-education` and `add-certification`, so each is
  checked as a form's add is: private items are written private,
  technologies confirmed, and facts have the source `owner`. Every add of
  one block commits in one transaction, and the open studios get its
  changes. A refused add rolls the whole block back, and the route answers 422.
- **Once.** The plan is built again inside the transaction. The second send
  of the same block finds everything in the bank and adds nothing, and an
  import that adds nothing commits nothing.
- **The answer.** `roles` lists every role (ID, kind, employer, title,
  start, end), so the caller can pick a `roleId`. `items` lists each role,
  project, fact, technology, school and certification in the order of the
  block with `added` (or `wouldAdd` on a dry run), the `id` of each record
  added, and for each one left out, its `reason` in the preview's words.
  `home` is the role the projects go to, and `ignored` what a role target
  leaves out. A block that cannot be read answers 200 with its `problem`
  and nothing added, so an empty dry run lists the roles. An unknown
  `roleId` answers 404 with the roles. `contract/import-report.ts` builds
  the report.

## What to read when changing it

- `packages/bank/contract/import.ts`, `import-items.ts`, `import-plan.ts`,
  `import-duplicates.ts`, `import-steps.ts`, `import-run.ts` and
  `import-report.ts`, with their tests, and
  `packages/bank/commands/import-commands.test.ts`
- `packages/bank/contract/import-route.ts`, `packages/bank/config/github.ts`,
  `packages/bank/types/github-unread.ts`, `packages/bank/service/github-secret-path.ts`,
  `packages/bank/service/github-source.ts`, `packages/bank/service/github-hygiene.ts`,
  `packages/bank/service/github-mine.ts`, `apps/app/lib/studio/mine-github.ts`,
  `features/studio/components/import-github-form.tsx` and `apps/api/src/bank-mine.test.ts`
  for in-Studio GitHub mining
- `packages/bank/service/bank-import.ts`, `tools/bank-import.ts`,
  `tools/repo-evidence.ts`, `tools/repo-evidence-git.ts` and
  `apps/api/src/bank-import.test.ts`, with their tests, for offline repo
  evidence indexing and the machine import
- `features/studio/screens/bank-import-screen.tsx`,
  `features/studio/components/import-parts.tsx`, `import-report.tsx`,
  `import-writers.ts` and `import-memory.ts`
- `features/studio/journeys/bank-import.journey.ts`, which pastes a block
  whose role is refused, fixes it, adds it, and reads the facts on the
  project word for word, then imports into the role, then imports a block
  whose role is a side project and finds it in the bank's group of side
  projects, at phone, tablet and desktop widths
- [The owner keeps the knowledge bank](./owner-keeps-the-bank.md) and
  [the writing coach](./writing-coach.md)
