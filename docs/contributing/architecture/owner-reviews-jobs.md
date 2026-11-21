# Journey: the owner reviews jobs

The studio pulls jobs from the job boards of watched companies every day.
The owner reviews them in the studio, sets the stage of each job, and adds a
job by hand. The owner edits every part of jobs by hand, with no chat.

| Question      | Answer                                                                       |
| ------------- | ---------------------------------------------------------------------------- |
| User          | The owner                                                                    |
| Arrives from  | The Jobs place of the studio, or Home through "Show new jobs" or "Add a job" |
| Goal          | Find the jobs worth the effort, and keep track of each one                   |
| Features      | Home, jobs                                                                   |
| Messages sent | None. A job shows in the studio. It sends no email, push or text             |
| Needs         | A daily schedule, a read of each watched job board, the sync engine          |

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
4. **The daily pull.** Once a day the server reads the board of each watched
   company. It keeps the postings that suit the preferences, as jobs at Found.
5. **"Pull now".** The button on the watching screen starts a pull at once.
   It stays off while a pull runs. A line counts the boards read so far.
6. **The jobs list.** Each row shows the title, the company, the place, the
   day it was found and its stage. The newest job comes first.
7. **Filters and search.** The tabs All, Found, Saved, Applied, Interviewing
   and Closed show their counts. All leaves out Closed. A search looks at the
   company, the title and the place.
8. **The stage.** The owner sets the stage from the row of the list, or on
   the job: Found, Saved, Applied, Interviewing or Closed.
9. **One job.** It shows its facts, its stage, a link that opens the posting
   in a tab of its own, and the posting as plain text.
10. **"Add a job".** `/studio/jobs/add` takes a link to a posting on a
    supported board, and the server reads it. For any other job, the owner
    types the company, the title, the place, a link and the posting.
11. **Delete.** A delete at the foot of a job asks first. A later pull does
    not add that posting again.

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

## How it works

Jobs is the package `packages/jobs`. Its four records are in the organization
group, in `contract/jobs.ts`.

| Record           | Fields                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `WatchedCompany` | `name`, `boardUrl`, and the last read: `lastReadAt`, `lastPostingCount`, `lastKeptCount`, `lastProblem`                       |
| `JobPreferences` | `titleWords`, `excludedWords`, `places`, `remote`, `leftOut`, with the ID `preferences`                                       |
| `Job`            | `company`, `title`, `place`, `posting`, `url`, `source`, `postingKey`, `companyId`, `stage`, `listed`, `readState`, `foundAt` |
| `JobPull`        | `running`, `startedAt`, `finishedAt`, with the ID `pull`                                                                      |

The tables are `jobs_companies`, `jobs_preferences`, `jobs_jobs` and
`jobs_pulls`. A fifth table, `jobs_dismissed`, keeps the posting of each job
the owner deleted. No record syncs it.

Nine commands write jobs, and the studio runs each one on the sync socket:

- `jobs/add-company`, `jobs/edit-company` and `jobs/remove-company`
- `jobs/edit-preferences`
- `jobs/pull-now`, which waits for the server
- `jobs/add-job`, `jobs/edit-job`, `jobs/set-stage` and `jobs/delete-job`

None offers an agent tool. The local changes are in `commands/jobs.ts`, so
the first screen loads one module for them.

### The pull

Two jobs of the outbox do the work that reaches a job board:

- `jobs/pull-boards` reads the boards of one organization. A company that the
  owner adds, or whose link changes, asks for a read of its board.
- `jobs/read-posting` reads the one posting of a job that the owner adds from
  a link.

The schedule `jobs/pull-boards` asks for a pull once a day. Each UTC day has
one job ID, so a server that restarts does not pull twice in a day. A server
that sleeps at midnight UTC pulls at its first tick after it wakes. A pull of
the schedule has no organization, so it pulls each one that watches a company.
A package lists its schedules in `schedules` of `runtime/server.server.ts`.

A pull follows these rules:

- It reads only the boards of watched companies, with one request for each
  board. It never searches job boards at large.
- Each request has a limit of 10 seconds and sends the client name
  `job-board-reader/1.0`. It follows no redirect and tries no second time.
- It reads four boards at once, and commits each board on its own. A slow
  or failed board never stops the others.
- `postingKey` names a posting by its provider, its board and its ID there.
  A second pull updates the same job, and never copies it.
- A pull never writes a stage. A closed job stays closed.
- A posting of a deleted job is in `jobs_dismissed`, and no pull adds it again.
- A job whose posting left its board gets `listed` false, and stays.

### Outside services

The server calls the public JSON APIs of three job boards. Each one needs no
key. `service/postings.ts` holds the shape of each one.

| Provider   | Board link                                                       | API that the server reads                                         |
| ---------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| Greenhouse | `boards.greenhouse.io/<name>`, `job-boards.greenhouse.io/<name>` | `boards-api.greenhouse.io/v1/boards/<name>/jobs?content=true`     |
| Lever      | `jobs.lever.co/<name>`, `jobs.eu.lever.co/<name>`                | `api.lever.co/v0/postings/<name>?mode=json`, or `api.eu.lever.co` |
| Ashby      | `jobs.ashbyhq.com/<name>`                                        | `api.ashbyhq.com/posting-api/job-board/<name>`                    |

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

Nothing. The package declares no route, and the public page reads no job.
`GET /public/bank` and the page data of `/` hold no job, preference or watched
company.

## Fit and resume

The fit rating and the resume of a job belong to the
[fit](../../product/features/fit.md) and [resume](../../product/features/resume.md)
features. The job screen shows neither, and the list order has no fit rating
to read.

## Proves

`features/studio/journeys/jobs-by-hand.journey.ts` adds two jobs by hand. It
saves one and closes the other. A second browser context shows both at their
stages. `/` and `GET /public/bank` hold no word of either job.

A journey cannot serve a job board. `packages/jobs/jobs/pull-boards.test.ts`
proves the pull with invented boards. A second pull keeps a closed job closed
and adds no copy. A deleted job stays deleted. A failed board names its
problem, and the other boards still pull. `apps/api/src/job-pull.test.ts` runs
a pull through the socket of the whole API.

## Rules the journey holds

- The studio pulls only from watched companies. It never searches all job
  boards.
- No job, preference or watched company reaches the public page.
