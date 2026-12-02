# Journey: the owner imports mined work

The owner mines an old git repository with an AI agent. The agent writes a
structured "bank-import" block. The owner pastes the block into the studio,
reads a preview with a tick for each item, and presses Add. The studio writes
each ticked item into the knowledge bank exactly as the block says. No model
runs, and nothing is reworded. Afterwards the owner edits the lines in the
studio as usual.

| Question      | Answer                                                                                 |
| ------------- | -------------------------------------------------------------------------------------- |
| User          | The owner, in the studio                                                               |
| Arrives from  | "Import" in the header of the knowledge bank, or beside "Add a project" on a role      |
| Goal          | Years of past work in the bank in minutes, in the words the owner checked              |
| Features      | Knowledge bank                                                                         |
| Proves        | An imported item reaches the bank word for word, and an item with a problem never does |
| Messages sent | None                                                                                   |
| Needs         | The bank's commands on the sync socket, and the checks of `packages/bank/contract/`    |
| Not covered   | The mining itself: the agent and its prompt live outside this repository               |

## The block, version 1

The mining prompt writes this exact shape. It is the contract between the
prompt and the studio.

```json
{
  "version": 1,
  "source": "a label for the repo",
  "role": {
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
  holds it.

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
   `bank+question` arrives unticked, with its question under it. The writing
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
   3 projects, 14 facts, 6 technologies". It opens the new or matched role,
   or the bank when the block has no role, with a report: "Added 1 role, 3
   projects, 14 facts". The report follows the bank, so an item that the
   server refuses later leaves it, and the report lists it under "Not added",
   with "Back to the import". The pasted text stays on the import screen
   while the studio is open.

## Rules

- **Validate first.** `readImport` in `packages/bank/contract/import.ts`
  reads the block, and the checks in `contract/import-items.ts` check each
  item with the bank's own rules before anything is written: the limits of
  `contract/limits.ts`, `YYYY-MM` months and the end not before the start
  (`datesProblem`), the website (`websiteOf`), the year (`yearProblem`) and
  the link of a certification (`linkOf`), and the name of a technology
  (`technologyOf`). An employer, a project name, a fact's text, a school and a
  certification's name may not be empty. A technology listed twice in one
  project keeps its first one.
- **Exactly as written.** No text is trimmed or reworded. The website is
  stored as its `https://` origin and a certification's link whole, as the
  forms store them. A technology takes its catalog name, such as PostgreSQL
  for "postgres", as one that the owner types does.
- **Matching on the bank.** A role with the same employer, in any case and
  with any spaces, and the same `start` as a role in the bank is that role.
  Its projects go there, the role stays as it is, and the preview says "Adds
  to your existing role at …". `matchingRole` in `contract/import-plan.ts`
  decides it.
- **A project of the same name.** A project whose name, in any case, is
  already under the role the projects go to arrives unticked, with "A project
  with this name exists". The owner can tick it to add it anyway. With no
  role in the block, the projects of no employer count.
- **On a role.** The projects go to that role. The block's role, schools and
  certifications are left out, and the preview says so.
- **Commands.** `runImport` in `contract/import-steps.ts` runs the bank's own
  commands as the owner through the sync engine, as the forms and the Home
  chat do: `bank/add-role`, `bank/add-project`, `bank/add-fact`,
  `bank/add-technology`, `bank/add-education` and `bank/add-certification`,
  then `bank/mark-private` right after the add of each private item. A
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

## What to read when changing it

- `packages/bank/contract/import.ts`, `import-items.ts`, `import-plan.ts` and
  `import-steps.ts`, with their tests, and
  `packages/bank/commands/import-commands.test.ts`
- `features/studio/screens/bank-import-screen.tsx`,
  `features/studio/components/import-parts.tsx` and `import-report.tsx`
- `features/studio/journeys/bank-import.journey.ts`, which pastes a block
  whose role is refused, fixes it, adds it, and reads the facts on the
  project word for word, then imports into the role, at phone, tablet and
  desktop widths
- [The owner keeps the knowledge bank](./owner-keeps-the-bank.md) and
  [the writing coach](./writing-coach.md)
