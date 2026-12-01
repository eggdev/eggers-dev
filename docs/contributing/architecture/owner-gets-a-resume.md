# Journey: the owner gets a resume

The owner saves a job, and the studio writes a resume for it from the bank.
Each line names the facts behind it. This journey proves the hard invariant
"nothing invents a number, a title, a date or an employer".

| Question      | Answer                                                              |
| ------------- | ------------------------------------------------------------------- |
| User          | The owner                                                           |
| Arrives from  | One job in the jobs list                                            |
| Goal          | A resume that answers the posting and says only what the bank holds |
| Features      | Jobs, fit, resume, profile, knowledge bank                          |
| Proves        | Hard invariant 4, as `nothing-invented` in the primitives registry  |
| Messages sent | None                                                                |
| Needs         | Model work on the server, a PDF of the resume, the sync engine      |

## Screens

1. **The owner saves a job.** The owner sets the stage of a job to Saved.
2. **The studio writes.** The studio writes a resume for the job by itself. It
   reads the posting, the fit rating, the bank, and the name and contact
   details from the profile.
3. **The resume.** The head shows the name and the contact details. The
   bullets follow Context, Action, Result and Learning, in that order.
4. **The facts behind a line.** The owner opens a line and sees the facts
   behind it. Each title, employer, date and number comes from those facts.
5. **Edit and keep.** The owner edits the text of the resume. The owner takes
   the resume as a PDF.

## States

- **Waiting for the resume.** The resume comes from model work on the server.
  It reaches the job as a record when the work ends.
- **Empty bank.** The resume holds only what the bank holds. It adds no title,
  employer, date or number to fill the space.
- **Error.** When the model work fails, the job says that its resume failed,
  and why. The studio never shows a line without its facts.
- **Offline.** The job opens with the resume that the device holds. A new
  resume needs the server.

<!-- kickoff: When the owner adds or corrects a fact after the resume exists, does the resume change, or does the owner ask for a new one? -->

## Proves

When the model is connected, the journey `nothing-invented` writes the resume
of a rated job. It checks that each line starts a sentence of a fact shown
under it, and that the fact is a bank fact word for word. See
[project intent](../project-intent.md#end-to-end-journeys).

## Implementation

The Resume section is on the job screen. Saving a rated job queues
`jobs/write-resume`, and so does a rating that finishes after the save. Both
queue only when the job has no resume lines yet. Only "Write resume again"
replaces a resume. Only outbox work calls `Model.ask`.

`packages/jobs/contract/resume.ts` declares the record, its two commands and
its job. `jobs_resumes` holds one private synced record per job, and deleting
the job removes it. An empty bank or a disconnected model fails a run before
any model call. A failed run keeps the last lines, so a rewrite never wipes an
edited resume. A run that stays writing for five minutes counts as stopped, and
"Write resume again" restarts it.

The model quotes whole sentences of one fact and cites it.
`contract/resume-grounding.ts` holds the rule for the server and the screen. A
line must start a sentence of each fact it cites, so "Did not lead" cannot
become "lead". Numbers stay whole, with their sign, range, ratio or bound. The
check collapses whitespace and straightens curly quotes on both sides. Citations
that do not hold the text are dropped. An answer with no supported line fails,
and so does a run whose bank changed meanwhile.

The owner edits one line at a time, by its index. An edit may only shorten a
sentence of a cited fact at a word end; new information goes into the bank
first. When the bank changes, the screen flags it and hides each line that the
current bank does not support. Copy, print and share leave them out too, and an edit of
another line keeps them.

The screen and every export group the lines under each role and project of the
bank, in part order within a project. The role's title, employer and dates come
from the bank record, and the header comes from the profile. On the web, Copy
gives plain text, and Print / Save as PDF opens a formatted page for the
browser's Save as PDF. On a phone, Share opens the share sheet with the text.
No PDF dependency or remote service is added.

`packages/jobs/commands/edit-resume.test.ts`, `jobs/write-resume.test.ts` and
`contract/resume-grounding.test.ts` prove these rules with the scripted fake
model and SQLite in memory. `features/studio/components/resume-export.test.ts` proves the
grouped export.
