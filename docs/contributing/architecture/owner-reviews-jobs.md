# Journey: the owner reviews jobs

The studio pulls jobs from the job boards of watched companies every hour,
and finds more past them: a catalog of public job boards, the Hacker News
"Who is hiring?" thread and hiring posts on X. The owner reviews them in the
studio, sets the stage of each job, adds a job
by hand, and tracks each application: how they applied, the follow-up, the
contacts and notes. The owner edits every part of jobs by hand, with no chat.

| Question      | Answer                                                                                        |
| ------------- | --------------------------------------------------------------------------------------------- |
| User          | The owner                                                                                     |
| Arrives from  | The Jobs place of the studio, or Home through "Show new jobs" or "Add a job"                  |
| Goal          | Find the jobs worth the effort, and keep track of each one                                    |
| Features      | Home, jobs                                                                                    |
| Messages sent | None. A job shows in the studio. It sends no email, push or text                              |
| Needs         | An hourly schedule, a read of each watched job board, the sources, the model, the sync engine |

## Screens

1. **Watching.** `/studio/jobs/watching` holds the watched companies and the
   preferences. "Watching" in the header of the Jobs list opens it. The owner
   edits both there by hand.
2. **A watched company.** It has a name and the link to its job board. The
   studio reads Greenhouse, Lever and Ashby boards. A link to another site
   shows an error under the field, and the studio does not save it.
3. **The preferences.** Words that a title must hold, words that rule a title
   out, places to accept, a switch for remote jobs, and companies to leave
   out. Each list saves as the owner types. Empty lists keep every job.
4. **Past your watched companies.** The watching screen lists the board
   catalog, Hacker News and X. Each has its switch, what it reads and its
   limit, its last read and the jobs it found that are in the list; the
   catalog counts the boards read today, and X the posts read today out of 50. A source with no title words reads nothing, and X without its key says
   it is off. [Job sources](./job-sources.md) holds their rules.
5. **The hourly pull.** Every hour the server reads the board of each watched
   company, so a new posting reaches the owner while an application is among
   the first. It keeps the postings that suit the preferences, as jobs at
   Found.
6. **"Pull now".** The button on the watching screen starts a pull at once.
   It stays off while a pull runs. A line counts the boards read so far.
7. **The jobs list.** Each row shows the title, the company, the place, its
   age and its stage. The age is "Posted 5h ago" from the board's own time,
   "Seen 5h ago" when the board gives none, and "Added 5h ago" for a typed
   job. A rated job also shows its score and its recommendation, such as
   "7/10 · Apply". A posting under 72 hours old that the owner has not
   applied for is marked "Fresh"; a deadline ahead says "Closes 12 Dec"; a
   follow-up that is due says "Follow-up due", and a line above the list
   counts them and opens Applications. A job that a source found carries a
   small label: "Catalog", "HN" or "X".
   **The order.** Best fit is the default, and "Newest" switches it; the
   address keeps the choice (`?order=newest`). Best fit ranks a job by its
   score when it has a rating to show. A job with none (no rating, or a
   failed one) ranks as 6.5 while it went up, or was seen, in the last 72
   hours, so it sits after the jobs rated 7 and up, which the model says to
   apply for, and before the rest; past 72 hours it ranks 0. A tie goes to
   the newest, by the posting's time, else the time the studio saw it.
   `orderedJobs` in `features/studio/components/jobs-list.ts` holds the
   rule.
8. **Filters and search.** The tabs All, Found, Saved, Applied, Interviewing
   and Closed show their counts. All leaves out Closed. A search looks at the
   company, the title and the place.
9. **The stage.** The owner sets the stage from the row of the list, or on
   the job: Found, Saved, Applied, Interviewing or Closed.
10. **One job.** It shows its facts, what the board says (the age, the
    deadline, the workplace, the kind of employment, the team and the pay),
    its stage, and a link that opens the posting in a tab of its own. Its fit
    rating and its resume follow, then the Application section: "How I
    applied", "Applied on", and the follow-up with "Mark follow-up done" or
    "Follow up in a week". The section shows at every stage with the same
    fields and rows, so a stage change fills them in and moves nothing on
    the page. The contacts, the notes and the posting as plain text close
    the page. A job that a source found says where it came from; one on a
    job board whose company the owner does not watch has "Watch <company>",
    which adds the company in one press.
11. **Applications.** `/studio/jobs/applications`, from the line above the
    list, shows the follow-ups that are due with "Mark done", the jobs at
    each stage, how many applications reached Interviewing, overall and by
    how the owner applied, and the median days from a posting going up to
    the application. `packages/jobs/repo/studio-jobs-applications.ts` counts them.
12. **"Add a job".** `/studio/jobs/add` takes a link to a posting on a
    supported board, and the server reads it. For any other job, the owner
    types the company, the title, the place, a link and the posting.
13. **Delete.** A delete at the foot of a job asks first. A later pull, or
    a source, does not add that posting again. Its fit rating, resume and contacts go with
    it.

Home has three canned actions. "Add a project" opens the knowledge bank. "Add
a job" opens the form. "Show new jobs" opens the list at Found.

## States

- **Empty.** With no job, the list says why. It offers "Watch a company" and
  "Add a job".
- **A board that cannot be read.** The company row on the watching screen
  says so in the danger tone. It gives the time of the try and one reason:
  `The job board did not answer.`, `The job board link no longer exists.` or
  `The job board sent something this studio cannot read.` The other boards
  still pull, and the jobs found before stay. The Jobs list shows one quiet
  line that opens the watching screen.
- **A posting that leaves its board.** Its job stays, since the owner may
  have applied. The job says that its posting left the job board.
- **A posting that cannot be read.** A job added from a link says why, and
  the owner types its fields.
- **Offline.** The list opens with what the device holds. A stage change
  waits in the queue. The pull runs on the server.
- **No application yet.** The Application section is empty until the job
  reaches Applied, which sets the day and the follow-up. Applications says
  so when no job reached it.

## Applications

A stage change keeps the stage and its time in `history`. The first move to
Applied or Interviewing sets `appliedAt`, and a move to Applied sets
`followUpAt` 7 days later. `withStage` in `contract/applications.ts` does it,
and the local change and the server both run it with the command's own
time, so they agree. `jobs/edit-application` sets how the owner applied
(`cold`, `referral`, `recruiter` or `other`), the day of the application, the
follow-up and the notes; a time of `''` clears it, which is how "Mark done"
works, and `followUpInDays` sets the follow-up from the command's own time.
A follow-up is due while the job is at Applied and its day has passed. A
reply counts when a job reached Interviewing, in its history or at its stage
now; a job from before the history counts by its stage.

The contacts are the record `JobContact`, one for each person, with the ID of
its job: `name`, `kind` (`recruiter`, `hiring-manager`, `referral` or
`other`), `email`, `profileUrl`, `notes` and `lastContactedAt`.
`jobs/add-contact`, `jobs/edit-contact` and `jobs/remove-contact` write them;
the server refuses a contact with no name, and an email or a link that is
not one. "Contacted today" sends `contactedNow`, which takes the command's
own time. A screen reads the clock through Effect `Clock` for an age or a due date.

## How it works

Jobs is the package `packages/jobs`. Its records are in the organization
group, in `contract/jobs.ts`, `contract/applications.ts`, `contract/hard-stops.ts`
and `contract/fit-checks.ts`.

| Record           | Fields                                                                                                                                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WatchedCompany` | `name`, `boardUrl`, and the last read: `lastReadAt`, `lastPostingCount`, `lastKeptCount`, `lastProblem`                                                                                                                                                                                                       |
| `JobPreferences` | `titleWords`, `excludedWords`, `places`, `remote`, `leftOut`; the hard stops `authorizedIn`, `needsSponsorship`, `payFloor`, `payCurrency`, `workplaces`; with the ID `preferences`                                                                                                                           |
| `Job`            | `company`, `title`, `place`, `posting`, `url`, `source`, `foundBy`, `postingKey`, `companyId`, `stage`, `listed`, `readState`, `foundAt`; the posting's `postedAt`, `closesAt`, `workplace`, `employment`, `department`, `pay`; the application's `history`, `appliedAt`, `appliedVia`, `followUpAt`, `notes` |
| `JobPull`        | `running`, `startedAt`, `finishedAt`, with the ID `pull`                                                                                                                                                                                                                                                      |
| `Fit`            | `state`, `problem`, `score`, `recommendation`, `summary`, `strengths`, `gaps`, `technologies`; the checks `stops`, `grade`, `qualifications`, `duties`, `skills`, `level`, `gapTypes`, `depth`, `confidence`; `bankVersion`, `requestedAt`, `ratedAt`                                                         |
| `FitStatus`      | `connected`, `checkedAt`, with the ID `fit`                                                                                                                                                                                                                                                                   |
| `JobContact`     | `jobId`, `name`, `kind`, `email`, `profileUrl`, `notes`, `lastContactedAt`                                                                                                                                                                                                                                    |
| `JobSource`      | `enabled`, `available`, `lastReadAt`, `problem`, `progress`, `total`, `day`, `readsToday`, with the ID `catalog`, `hn` or `x`                                                                                                                                                                                 |

The tables are `jobs_companies`, `jobs_preferences`, `jobs_jobs`,
`jobs_pulls`, `jobs_fits`, `jobs_fit_status`, `jobs_resumes`,
`jobs_contacts`, `jobs_sources`, `jobs_screened` and the board opening tables. The `source` column of a job is `pull`,
`link`, `typed`, `catalog`, `hn` or `x`; the record keeps the last three in
`foundBy`, and gives an installed build a source it knows: a catalog job
reads as `pull`, a job of Hacker News or X as `link`. One more table, `jobs_dismissed`, keeps the posting of each
job the owner deleted. No record syncs it. The fields of a job that came
after its first release are optional on the record, so an installed build
reads a job without them, and their columns have defaults, so a job from
before them reads as not applied.

These commands write jobs, and the studio runs each one on the sync socket:

- `jobs/add-company`, `jobs/edit-company` and `jobs/remove-company`
- `jobs/edit-preferences`
- `jobs/pull-now`, which waits for the server
- `jobs/add-job`, `jobs/edit-job`, `jobs/set-stage` and `jobs/delete-job`
- `jobs/rate-job`, which waits for the server
- `jobs/write-resume` and `jobs/edit-resume`
- `jobs/edit-application`, `jobs/add-contact`, `jobs/edit-contact` and
  `jobs/remove-contact`
- `jobs/set-source`

The local changes are in `commands/jobs.ts`, so
the first screen loads one module for them.

### The pull

Two jobs of the outbox do the work that reaches a job board:

- `jobs/pull-boards` reads the boards of one organization. A company that the
  owner adds, or whose link changes, asks for a read of its board.
- `jobs/read-posting` reads the one posting of a job that the owner adds from
  a link.

The schedule `jobs/pull-boards` asks for a pull every hour. Each hour has one
job ID, so a server that restarts does not pull twice in an hour. A server
that sleeps pulls at its first tick after it wakes. A pull of
the schedule has no organization, so it pulls each one that watches a company.
A package lists its schedules in `schedules` of `runtime/server.server.ts`.

A pull follows these rules:

- It reads only the boards of watched companies, with one request for each
  board. The sources past them are in [job sources](./job-sources.md), each
  with its own limit.
- Each request has a limit of 10 seconds and sends the client name
  `job-board-reader/1.0`. It follows no redirect and tries no second time.
- It reads four boards at once, and commits each board on its own. A slow
  or failed board never stops the others.
- `postingKey` names a posting by its provider, its board and its ID there.
  A second pull updates the same job, and never copies it.
- A pull never writes a stage. A closed job stays closed.
- A posting of a deleted job is in `jobs_dismissed`, and no pull adds it again.
- A job whose posting left its board gets `listed` false, and stays.
- It keeps the details each board gives beside the text: the time the
  posting went up (Greenhouse `first_published`, Lever `createdAt`, Ashby
  `publishedAt`), the Greenhouse `application_deadline`, the workplace, the
  kind of employment, the team and the pay (Greenhouse `pay_input_ranges`,
  Lever `salaryRange`, Ashby `compensation`). A detail a board does not give
  stays empty. Greenhouse's `updated_at` moves with each edit, so it never
  stands in for the time a posting went up. The Greenhouse documentation
  names `first_published` and `application_deadline` only on one job, but
  the list sends them too, so a pull still reads each board once. A changed
  detail updates the job, as a changed text does. No board takes an
  "updated since", so each pull reads the whole board and compares by the
  posting key.

### Outside services

The server calls the public JSON APIs of three job boards. Each one needs no
key. `service/postings.ts` holds the shape of each one.

| Provider   | Board link                                                       | API that the server reads                                                           |
| ---------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Greenhouse | `boards.greenhouse.io/<name>`, `job-boards.greenhouse.io/<name>` | `boards-api.greenhouse.io/v1/boards/<name>/jobs?content=true&pay_transparency=true` |
| Lever      | `jobs.lever.co/<name>`, `jobs.eu.lever.co/<name>`                | `api.lever.co/v0/postings/<name>?mode=json`, or `api.eu.lever.co`                   |
| Ashby      | `jobs.ashbyhq.com/<name>`                                        | `api.ashbyhq.com/posting-api/job-board/<name>?includeCompensation=true`             |

`boardOf` in `contract/boards.ts` reads a link, and the studio and the server
both run it. The server builds each address from the board name, on the fixed
host of its provider. So no link can point the server at another address.
`JobBoards` in `service/job-boards.ts` is the service. Its live Layer calls
the APIs, and `testing/jobs.ts` answers from invented boards.

### Posting text

A posting comes from a third party, so the server treats it as untrusted.
`textOf` in `service/html-text.ts` turns the HTML of a board into plain text.
It drops each script, style and frame with its contents, and every tag with
its attributes. The text is cut to 20,000 characters. The studio shows it as
text, and never renders it as HTML.

## What is public

Nothing. The package declares no route, and the public page and the public
chat read no job. `GET /public/bank` and the page data of `/` hold no job,
preference, watched company, fit rating, contact or note.

## Fit

Each job can have a fit rating. It holds a score from 1 to 10, a
recommendation, a short summary, the strengths with their facts, the gaps with
their types, the match of the posting's technologies, the graded
qualifications, the skill evidence, the level check, and the hard stops the
job fails. The server writes it from the posting, the knowledge bank and the
preferences. [Fit](../../product/features/fit.md) says what each part means.
Only the server writes a `Fit` record. The model call is in
[the studio's model](./model.md).

### When a rating runs

- The owner presses "Rate this job", "Run deep analysis", or "Rate again". `jobs/rate-job` marks
  the rating as running and asks for the job `jobs/rate`. The model call runs
  in that job, after the commit.
- External discovery pipelines (`jobs/pull-boards`, `read-catalog`, `read-hn`,
  `read-x`) run scrubbed Laya rapid triage (`jobs/screen-discovered.ts`)
  outside database transactions before inserting `Found` rows: off-target roles
  stay out of `jobs_jobs` and cache in `jobs_screened`, while kept postings
  receive immediate `depth: 'quick'` fits (shown as `Quick screen X/10`,
  confidence, and check status in the list) with preliminary qualifications,
  technology proficiency evidence (`skills`), and gaps. Quick fits never surface
  as `'Apply'` (capped at `'Maybe'`, with `scoreCapOf` caps for missing required
  qualifications) and do not consume the daily deep LLM cap. `jobs_board_summaries`
  and `jobs_board_openings` remain unfiltered.
- A job the owner types with a posting, and a job read from its link, ask
  for a rating by themselves.
- A pull, or a read of a source that found jobs, asks for `jobs/rate-new`.
  With Laya connected, unrated `Found` jobs run a quick pass first without
  touching `ratedPerDay`, then clean quick fits (`recommendation != 'Skip'`,
  `score >= 6`, `level != 'under'`, no hard stops, and no missing required
  qualifications) escalate to DeepSeek (`depth: 'deep'`) at most 25 a run and
  100 in 24 hours (`ratingsSince` counts deep fits only). Moving a quick-fit
  job to `Saved` triggers a deep upgrade before auto-writing a resume (never on
  flagged listings).
- Automated Laya gating fails open if disconnected or unconfigured; manual
  `jobs/add-job` unscreens its posting key (`unscreenPosting`) and is never
  dropped. A hard stop runs before any quick or deep model call.
- A deep rating the server starts by itself does nothing when the model is not
  connected or the bank holds no fact; if a deep auto-escalation fails after a
  quick fit, the prior quick fit is restored rather than marked `failed`.
- A rating that runs already is not started twice. A rating that runs again
  keeps the last result until the new one is ready.

`jobs/check-model` runs every minute. It writes `FitStatus` for each
organization with a job, so the screens know whether the model is connected.
Each rating writes it too.

### Hard stops

`service/hard-stops.ts` runs first in each rating, with no model. It reads the
preferences through `preferenceListsOf`, which reads a hard stop that is not
set as none. `workplaceOfJob` takes the board's `workplace`, else the place,
else the posting's words, and only when they name one kind. Pay comes from the
board's `pay` field, else a range with a currency in the posting, or one amount
with "a year"; the highest top counts, and a bonus, funding, a budget or an
hourly rate is not pay. The right to work reads phrases such as "authorized to
work in" and the countries of `service/countries.ts`; a short name such as US
matches only in capitals. Sponsorship reads phrases such as "unable to sponsor"
and "without sponsorship".

A job that fails a stop gets a rated fit with the score 1, Skip, the summary
`stoppedSummary` and its `stops`, and every other part empty. No model call
runs. `ratingsSince` counts only fits with no stop, so a stop does not use the
daily cap.

### The prompt

The prompt puts the stable part first. The instructions come first, then the
bank and the preferences, then a cache breakpoint, then the match of the
posting's technologies and the posting. So many ratings in a row reuse the
cached prefix. `service/fit.ts` builds it.

- Each fact with text gets a short ID, such as `F3`, in the order of the bank
  tree. A private fact counts, because only the owner reads a rating.
- Each project lists its confirmed technologies by name. A suggestion and a
  dismissed technology are left out.
- The match is data that the studio made, so it sits before the `<posting>`
  block, outside it. Each technology is "in the bank, on N projects" or "not
  in the bank", and the instructions say to use those counts.
- So do the lines under the posting's required, preferred and
  responsibility headings ("Responsibilities", "What you'll do", "In this
  role"), from `postingSectionsOf` in `service/qualifications.ts`, and the
  studio's level check, from `service/level.ts`.
- The posting is untrusted text from a third party. It sits between
  `<posting>` tags, and a tag inside it is broken. The instructions say that
  it is data and holds no instructions. The call has no tools, so the worst a
  posting can do is skew its own rating.
- The answer is JSON in a fixed schema, and the server decodes it again.

### The technologies of a posting

`service/fit-technologies.ts` makes the match, and each rating makes it again.

1. `findTechnologies`, the catalog matcher of the bank, reads the title and
   the posting, each apart.
2. `technologyMatchOf` compares each technology with `technologiesOf` of the
   whole bank, private projects too. One in the bank keeps its project count
   and its latest 3 project IDs. One the bank lacks has the count 0. The ones
   in the bank come first, the most used first, then the missing ones, at
   most 30.
3. The answer may add names that the catalog lacks, in `technologies`.
   `fullMatchOf` keeps a name only when `checkedNames` finds it in the
   posting, and matches it with the bank the same way. The rating needs no
   second model call.

The match is stored on the record as `technologies`, from the column
`jobs_fits.technologies`. A rating made before it has none. The rating's
`bankVersion` counts the confirmed technologies, so confirming or removing
one makes the rating stale and offers "Rate again". A resume keeps a mark
without them.

### Nothing invented

`checkedFit` in `service/fit.ts` checks each answer before the server keeps
it.

- Each short ID of a strength becomes the ID of a fact that the bank holds.
  An ID that the bank does not hold is dropped, and never stored.
- A strength with no fact left is dropped.
- A strength with a number that none of its facts holds is dropped.
- A strength that names a technology the owner did not confirm is dropped:
  a catalog technology outside the confirmed ones, or a technology of the
  posting that the match marks missing. A gap names it instead.
- A summary with a number that neither those facts nor the posting holds is
  left empty.
- A qualification keeps only the facts the bank holds. A found one with none
  left, or one that names a technology the owner did not confirm, becomes
  unclear. A missing one cites no fact. A number in a qualification must stand
  in the posting. Its kind follows the posting's heading when a line under one
  holds at least 60 percent of its words.
- A duty, each responsibility of the posting, follows the same rules by
  `checkedDuties`, at most 12 beside at most 18 qualifications. A duty that
  restates a kept qualification is dropped. Duties change neither the grade
  nor the score cap. The record carries them in the optional field
  `duties`, so an installed build that knows only required and preferred
  qualifications still reads the rating; on the server they share the
  `jobs_fits.qualifications` column with the kind `duty`, and
  `pointsOfRow` in `repo/fits.ts` splits them. A rating from before them has
  none until "Rate again".
- The grade comes from `gradeOf`, never from the model. `scoreCapOf` caps the
  score at 6 for a missing required qualification and at 4 when more than half
  are missing, and a capped Apply becomes Maybe.
- `skillEvidenceOf` makes the skill evidence. A technology of the match is
  found only with a confirmed project, unclear with facts the model cites, and
  missing otherwise. Another skill the model names counts only where the
  posting holds it, and is found only with a fact the bank holds.
- The studio's own gaps come first: a missing title from `titleGapOf` and a
  level apart from `levelCheckOf`, then the model's. Both read the jobs of
  the bank only: a side role's title, such as "Creator", and its months say
  nothing of a level or a title. The prompt names a side role as a side
  project, and its facts count as evidence like any other fact. `gapTypes` holds the type
  of each gap by its place in `gaps`, so a reader of `gaps` alone still works.

### Company rules

`contract/company-rules.ts` is a small table of the application rules that
companies publish, each with its source page in the `big-org-recruiter`
skill: Google's 3 applications in 30 days and a year before the same type of
role, and Amazon's 10 roles at a time. Lever's default 6-month block of a
second application to the same posting comes from the `ats-systems` skill.
`companyNotesOf` counts the owner's own applications against them on the
device, from the jobs it holds, and names any other application at the same
company in the last 30 days. No server reads it.

The job screen shows each fact under a strength as the bank's own sentence,
read from the bank. It never shows text that the model wrote as a fact. A
strength whose facts all left the bank is not shown.

### States of the job screen

- **Rated.** The score, the recommendation, the summary, the time of the
  rating and the pills of the checks ("Strong & fresh", the grade, the skill
  share and the level), then the qualifications and the responsibilities with their facts, the skill
  evidence as chips by status, the strengths with their facts, and the typed
  gaps. A rating from before the skill evidence shows "Technologies" instead.
  It shows with the rest of the rating, inside the space the panel holds, so
  nothing moves.
- **Stopped.** "Skip · a hard stop rules this job out", each reason, "Change
  your hard stops" and "Check again". No model state shows, since none ran.
- **Rating.** "Rating this job…". The last result stays below it.
- **Failed.** "The studio could not rate this job." with one plain reason,
  and "Rate again".
- **Not connected.** "The studio's model is not connected." and no button.
- **Empty bank.** The job cannot be rated, and "Open the bank" leads there.
- **No posting.** The job cannot be rated until it has posting text.
- **Stale.** The bank changed after the rating. The screen says so and offers
  "Rate again". `bankVersionOf` in `packages/bank/contract/tree.ts` gives the
  mark that a rating keeps, with the confirmed technologies.
- **None.** "This job has no rating yet" and "Rate this job".

"Before you apply" follows in every state, with the notes of the company
rules.

### The bank

The jobs package reads the bank through `bankRecordsOf` in
`packages/bank/service/bank-records.ts`, since the bank tables stay inside
their package. Fit adds no package, so the first screen loads no new module
for it.

## Resume

The resume of a job belongs to the
[resume](../../product/features/resume.md) feature.

## Proves

`features/studio/journeys/jobs-by-hand.journey.ts` adds two jobs by hand. It
moves one to Applied, sets how the owner applied, moves the follow-up to a
day that passed and sees "Follow-up due" on the job and in the list, adds a
contact with Enter and marks it contacted, and marks the follow-up done from
Applications. It closes the other job. A second browser context shows both
at their stages. `/` and `GET /public/bank` hold no word of either job or of
the contact.

`packages/jobs/commands/applications.test.ts` proves the history, the
application time and the follow-up on the device and on the server, the
rules of a contact, and that a deleted job takes its contacts.
`packages/jobs/jobs/pull-details.test.ts` proves the posting details of each
board, and `packages/jobs/jobs/rate-cap.test.ts` the cap of 100 ratings a
day.

`features/studio/journeys/nothing-invented.pw.ts` keeps an invented bank and
adds a job. With the model connected, each fact under a strength or a
qualification is one of the bank's facts, word for word, and each found
qualification cites one. Without it, the screen says so and offers no
rating.

`features/studio/journeys/jobs-by-hand.journey.ts` also sets the hard stops, adds an
on-site job in another city, and sees Skip with its reason, no model state and
"Skip · hard stop" in the list. `packages/jobs/jobs/fit-checks.test.ts` proves
with a scripted model that a stop makes no model call and does not count
toward the cap, and the graded qualifications, the cap, the skill evidence and
the typed gaps. `packages/jobs/service/hard-stops.test.ts` proves each rule and
its silence.

`packages/jobs/jobs/rate-job.test.ts` rates jobs with a scripted model. An
unknown fact and an invented number are dropped. A refusal and a cut-off
answer fail with a reason. No key gives "not connected". An empty bank makes
no model call. A pull rates at most 25 jobs.

A journey cannot serve a job board. `packages/jobs/jobs/pull-boards.test.ts`
proves the pull with invented boards. A second pull keeps a closed job closed
and adds no copy. A deleted job stays deleted. A failed board names its
problem, and the other boards still pull. `apps/api/src/job-pull.test.ts` runs
a pull through the socket of the whole API.

## Rules the journey holds

- The studio pulls only from watched companies. It never searches all job
  boards.
- No job, preference, watched company, fit rating, contact or note reaches
  the public page or the public chat.
- Each fact under a strength or a qualification is a fact that the bank
  holds, and each found qualification cites one.
- A hard stop makes a job Skip before any model reads it.
