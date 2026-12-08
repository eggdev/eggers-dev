# Journey: the owner keeps the knowledge bank

The owner reads, searches and edits the knowledge bank in the studio by hand.
A visitor's public page answers from what is not marked "Private". This
journey proves the hard invariant "nothing private reaches the public page".

| Question      | Answer                                                                         |
| ------------- | ------------------------------------------------------------------------------ |
| User          | The owner, then a visitor                                                      |
| Arrives from  | The studio, behind Cloudflare Access. The visitor arrives from a link          |
| Goal          | A true account of the owner's work, as roles, projects and facts               |
| Features      | Knowledge bank, public page                                                    |
| Proves        | Hard invariant 2, as `private-stays-private` in the primitives registry        |
| Messages sent | None                                                                           |
| Needs         | The sync engine, and a public read of the bank that leaves out what is private |

## Screens

1. **The knowledge bank.** The list shows each role, newest first, with its
   projects and the fact count of each. A role held now comes first. The side
   projects follow in their own group, under "Side projects", in the same
   order. The heading of that group holds "Add a side project", and shows
   alone while there is none. Projects of no employer follow, under "No
   employer". A role with a website shows
   its host, such as `nba.com`, under the employer. "Add a role" and
   "Import" are the actions of the header. "Import" pastes a block that an
   agent mined from an old repository: see
   [the owner imports mined work](./owner-imports-work.md). A lock and the
   word "Private" mark each private role and project.
2. **Search.** A field over the list filters it on the device, 200 ms after
   the last key. It looks at each employer, title, project name and fact. A
   fact that matches shows under its project. A search with no match says so,
   and offers "Clear search".
3. **A role.** The owner edits the employer, its website, the employer's
   legal name for a resume, the title, the industry-standard title, the
   location, the start and the end. The website takes a bare domain, such as `nba.com`, or
   a whole link, and saves its `https://` origin. Under the field, the host
   links to the site in a new tab. A month and a year make a date: the month is a select, and the year is a
   field of four digits. The switch "I work here now" stands for a role with no
   end. The writing coach lists what the role lacks. The role lists its
   projects, with "Add a project" and "Import", which adds the projects of a
   mined block to this role. The switch "Side project" makes the role a side
   project of the owner's own, such as an app: "Employer" reads "Name",
   "Title" reads "Your part", and the legal name, the standard title and the
   location go away. The writing coach asks a side project for nothing.
4. **A project.** The owner edits the name, the role, the scope and the four
   parts. The scope is three short lines: the team size, the partner teams,
   and the users or scale. Each part has a hint that says what it is for. The
   writing coach lists what the parts lack, and each part and each fact has
   "Suggest stronger wording". See [the writing coach](./writing-coach.md).
   The facts follow as a list. "Add a fact" adds an empty fact with the focus
   in it. Enter in a fact with text adds the next one.
5. **Technologies.** A section on a project shows its confirmed
   technologies as chips, each with a remove. A field adds one by name, and
   offers the catalog names that start with what the owner types. Enter adds
   the first offer, or the typed name when the catalog has none. The
   suggestions show apart as dashed chips, each with a confirm and a dismiss.
   A hover, a focus or a long press on one shows the passage that names it.
   The space of the suggestions keeps its height for one row, so nothing
   below moves when they arrive. The switch "Actively working on" is in the
   project form. A role lists the confirmed technologies of its projects,
   each with its count of projects.
6. **Education and certifications.** A row at the foot of the bank opens
   one screen for both. "Add a school" and "Add a certification" each add a
   card with its first field ready. A school has its school, degree, field of
   study, start and end month and year, and optional honors. A certification
   has its name, issuer, year earned, an optional expiry month and an
   optional link. Each card has its own "Private" switch, and a delete that
   asks first. After a delete, the focus moves to the add button.
7. **The owner edits.** Each field saves after a pause of 500 ms, and when it
   loses the focus, as in the profile form. It has no Save button. A line at
   the top says "Saving…", then "All changes saved".
8. **"Private".** A switch on a role, a project, a school or a
   certification, and a toggle on each fact, set the mark. The mark waits for the server, so the control shows its new
   state as pending until the server answers.
9. **Delete.** A delete stands apart at the foot of a role or a project, in
   the quiet style. A press turns it into a question that names what goes,
   such as "Delete this project and its 5 facts?", with "Delete" and "Keep".
   The focus moves to "Keep". A fact has the same delete, in its row.

## States

- **Empty.** The list says why it is empty, and offers "Add your first role".
  A role with no project says "No projects yet".
- **Error.** A date that is not a month, an end before the start, a year
  that is not four digits, or a website or a link that is not one, shows a
  sentence under the field. The field does not save it. The server runs the
  same checks, and the status line then says why.
- **Offline.** An edit shows at once and waits on the device. The status line
  says "Offline. Changes are kept on this device." The "Private" mark stays
  pending until the server answers.
- **Missing.** A link to a role or a project that is gone says so, and links
  to the bank.

## How it works

The bank is eight records of the organization group. `bankContract` in
`packages/bank/contract/bank.ts` lists them. The schools and certifications
are declared in `contract/credentials.ts`, the suggestions in
`contract/suggestions.ts`, and the agent stats in `contract/agent-stats.ts`
(see [the agent stats](./agent-stats.md)). A role, a project, a fact, a school and a
certification each have a "Private" mark, `private`.

| Record              | Fields                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `Role`              | `kind`, `employer`, `website`, `title`, `standardTitle`, `location`, `legalName`, `start` and `end` as `YYYY-MM` or '', `private` |
| `Project`           | `roleId`, '' for no employer, `name`, `context`, `action`, `result`, `learning`, `teamSize`, `partners`, `reach`, `active`        |
| `Fact`              | `projectId`, `text`, `source`, `private`                                                                                          |
| `ProjectTechnology` | `projectId`, `key`, `name`, `status`, `source`, `evidence`                                                                        |
| `Education`         | `school`, `degree`, `field`, `start` and `end` as `YYYY-MM` or '', `honors`, `private`                                            |
| `Certification`     | `name`, `issuer`, `year` as `YYYY` or '', `expires` as `YYYY-MM` or '', `link`, `private`                                         |
| `WordingSuggestion` | `projectId`, `recordId`, `part`, `state`, `problem`, `original`, `text`. See [the writing coach](./writing-coach.md)              |
| `AgentStats`        | `asOf`, `document`: the merged upload of the agent stats. Only the server writes it                                               |

An empty `end` is a role that the owner holds now. `website` is the
employer's `https://` origin, such as `https://nba.com`, or ''. It came after
the first release, so it is optional on the record. A role that a device
saved before it reads as having none. The same holds for `standardTitle`,
`location` and `legalName` of a role, and for the scope of a project.
`legalName` is '' to use the employer as typed.

`kind` is `job` for a time of work at an employer, or `side` for a side
project of the owner's own. A side role reuses the role's fields: `employer`
is the side project's name, `title` is the owner's part, such as "Creator",
`website` is its whole public link, path and query too, such as the page of
an app in a store, where a job keeps only the employer's origin
(`roleWebsiteOf` in `contract/checks.ts`, with `linkOf` for a side role). A
side role turned into a job keeps only the origin of its link. Its
projects are ordinary projects under it. `kind` came later still, so a role
that a device saved before it reads as a job, through `roleKindOf`. The
migration `20261202202955_role_kind` adds the column with a default of `job`,
so each role from before stays a job. A side role is never an employer: the
level check of a fit rating reads no side role, the resume puts it under
Projects, and the public bank lists it apart from the work history.
A Studio that was already open when the deploy of side projects went out
runs the code from before it: reload it once, so its forms and lists know
the kind. `active` is the switch
"Actively working on", and a project saved before it reads as not active.
Projects keep no dates: the owner decided that. Each record also has
`createdAt` and `updatedAt`. Inside a parent, records keep the order the owner
added them. The tables are `bank_roles`, `bank_projects`, `bank_facts`,
`bank_project_technologies`, `bank_education`, `bank_certifications` and
`bank_suggestions`, keyed by the organization and the ID. The migration
`20261202040112_credentials_and_coach` added the last three tables and the new
columns of roles and projects, each with a default of '', so a row from
before reads as empty.

Twenty-three commands write the bank, and the studio runs each one on the sync socket:

- `bank/add-role`, `bank/edit-role` and `bank/delete-role`
- `bank/add-project`, `bank/edit-project` and `bank/delete-project`
- `bank/add-fact`, `bank/edit-fact` and `bank/delete-fact`
- `bank/mark-private`, which waits for the server
- `bank/add-technology`, `bank/confirm-technology`, `bank/dismiss-technology`
  and `bank/remove-technology`
- `bank/add-education`, `bank/edit-education` and `bank/delete-education`
- `bank/add-certification`, `bank/edit-certification` and
  `bank/delete-certification`
- `bank/suggest-wording`, which waits for the server, `bank/accept-suggestion`
  and `bank/dismiss-suggestion`

Each command takes plain values and names its record by ID, so the Home chat
can run the same commands. A fact's `source` is `owner`, or `agent-stats` for
a fact that the agent stats keep; a fact from before the field is the
owner's. The edit of a fact refuses a fact of the agent stats, as
`packages/bank/service/agent-stats.test.ts` proves, and the studio
shows it as text with its "Private" toggle and its delete. The add of a role, a project, a fact, a school
and a certification takes an optional `private`. With `true`, the server
and the device write the record "Private" in the transaction that adds it,
so no public read ever sees it; the import sends it for each private item.
Left out, as each form leaves it, the record starts public. An edit names only the
fields that change. A delete of a role removes its projects and their facts
in one transaction. A delete of a project removes its facts, its
technologies and its suggestions. The checks of a date, a year, a website and
a link are in `packages/bank/contract/checks.ts`, and the studio and the
server both run them. `linkOf` keeps a certification's whole link, and puts
`https://` before a bare one. `websiteOf` takes a bare domain or a
whole link. It lowercases the host, and drops the path, the query and the
fragment. It refuses any text that is not a web host, such as a mail address
or a bare word. It refuses an IP address, and a host with a user or a port.
An empty website clears it.

The twenty-one commands that show at once keep their local changes in one module,
`packages/bank/commands/bank.ts`. Each such module loads before the first
paint of every page. A delete removes only the record it names on the device.
`bankTree` in `contract/tree.ts` leaves out a project whose role is gone, and
a fact whose project is gone, until the server removes them too.

The studio forms share `features/studio/components/autosave.tsx` with the
profile form: the pause, the save on blur and the status line.

## Technologies

`ProjectTechnology` holds one technology of one project. Its ID is
`<projectId>:<key>`, so a project holds each key once. `status` is
`confirmed`, `suggested` or `dismissed`, and `source` is `owner` or `found`.
`evidence` is the passage of the project's text that names a found one.

- **The catalog.** `contract/catalog.ts` lists about 200 known technologies,
  each with a key, a display name, a kind and its aliases. A typed name takes
  its catalog entry by name or alias, in any case. A name the catalog lacks
  keeps its spelling, with the key of `technologyKeyOf`.
- **The matcher.** `findTechnologies` in `contract/technologies.ts` finds the
  catalog in the parts and the facts of a project, on word boundaries. An
  alias written as `=TS` matches only in its case. "Go" also needs a
  context, such as "in Go" or "Go services". A name inside a longer name, such
  as "JS" in "Next JS", counts only at its start.
- **The search.** A change to a project's words, or to a fact, asks for the
  job `bank/find-technologies` after a pause of 10 seconds. Each change in
  one pause asks for the same job, so a run of edits makes one search. The
  job runs the matcher, then asks the model for names when it is connected.
  `checkedNames` keeps a model's name only where it, or an alias of its
  catalog entry, stands in the text. It writes each new key as a suggestion,
  and drops a suggestion whose words left the text. It never brings back a
  dismissed key, and never lowers a confirmed one.
- **The commands.** The owner adds a technology as confirmed. A confirm and
  a dismiss move only a suggestion. A remove moves a confirmed one to
  dismissed, so the search does not suggest it again. Adding it by name again
  confirms it.
- **The roll-up.** `technologiesOf(projects, roles, technologies)` in
  `contract/technology-rollup.ts` counts each confirmed technology once per
  project. It lists the projects the latest first (`latestFirst`), and the
  roles they belong to. `publicTechnologiesOf` takes the same arguments and
  leaves out each private project, each project of a private role and each
  project whose role is gone; `publicProjectsOf` picks those projects. The
  fit rating reads `technologiesOf` of the whole bank, and the public chat
  reads `publicTechnologySummaryOf` of `contract/public-technologies.ts`,
  which counts with `publicTechnologiesOf`.

## What is public

`publicBankOf` in `packages/bank/contract/public.ts` is the one function that
decides what a visitor may get from the bank:

- A private role hides itself, its projects and their facts. This holds for
  a side role too.
- A private project hides itself, its four parts and its facts.
- A private fact, school or certification hides itself.
- A school with no school and no degree, and a certification with no name,
  stay out.
- A fact with no text, and a record whose parent is gone, stay out too.
- A public project carries the names of its confirmed technologies, by name,
  and its switch `active`. A suggestion, a dismissed technology and each
  passage stay out.

`GET /public/bank` on the API answers `{ "bank": { "roles": [...],
"sideProjects": [...], "projects": [...], "education": [...],
"certifications": [...] } }`. `roles` holds the jobs, the work history, and
`sideProjects` the side roles, each with `employer`, `website`, `title`,
`start`, `end` and its public `projects`, and no `legalName`,
`standardTitle` or `location`, which only an employer has. It came later,
so a reader takes it as optional. The public chat
lists the side projects after the work history, each as the person's own
work and never as an employer. Each role holds
`employer`, `website`, `title`, `start`, `end`, `standardTitle`, `location`,
`legalName` and its public `projects`. Each project holds `name`, `context`,
`action`, `result`, `learning`, `facts`, a list of sentences, `technologies`, a
list of names, `active`, `teamSize`, `partners` and `reach`. Each school holds
`school`, `degree`, `field`, `start`, `end` and `honors`, the latest end first.
Each certification holds `name`, `issuer`, `year`, `expires` and `link`, the
latest year first. Every field after `technologies` came later, so a reader
takes it as optional. The public chat reads the same fields. `projects` at the top holds the
projects of no employer. The answer holds no ID, no mark, no time and no count,
so nothing in it tells what was left out. It holds no sync data. An empty bank
answers five empty lists. No shared cache keeps the answer.

The loader of the public page reads the bank in
`apps/app/lib/public-page/read-public.ts`, beside the profile. The page uses
the bank only for the public chat. A build with no chat reads no bank, and
the page data holds an empty list. A development build answers with canned
replies from the real public bank. A bank that cannot be read leaves the
profile in place, and the chat then has no facts to answer from.

## Proves

The journey for `private-stays-private` is
`features/studio/journeys/private-stays-private.journey.ts`. The owner adds a
role, a project and two facts, and marks one fact private. `GET /public/bank`
and the server HTML of `/` then hold the public fact and never the private
one. The owner marks the project private, and neither fact is in either
response.

`features/studio/journeys/bank-on-server.journey.ts` adds a role with its
standard title, a project and a fact, and a school. A second browser context
with no local data then shows the same bank, so the bank lives on the server.
On the way, the writing coach asks for the standard title and a measured
Result, and each item goes once the owner writes it. See
[project intent](../project-intent.md#end-to-end-journeys).
