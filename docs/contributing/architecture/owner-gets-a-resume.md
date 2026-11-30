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

The journey for `nothing-invented` saves a job. It then checks that each
number in its resume appears in a fact that the line names. See
[project intent](../project-intent.md#end-to-end-journeys).

## Implementation

The Resume section is on the job screen. Saving a rated job queues
`jobs/write-resume`; if its rating finishes after saving, the rating queues it.
The owner can also ask for a resume on any rated job. Only outbox work calls
`Model.ask`, with the posting and fit rating as data and the bank as context.

`packages/jobs/contract/resume.ts` declares the record, its two commands and its
job. `jobs_resumes` holds one private synced record per job. Deleting the job removes
its resume. The additive migration leaves existing jobs and ratings intact.
A job without a rating cannot request a resume. Missing model credentials and
model failures become screen states, never sample output. No sample resume
source remains in this build.

The model selects verbatim passages from facts in Context, Action, Result,
Learning order. The server rejects a line if any citation is missing or its text
is not a contiguous passage in a cited fact. This intentionally favors traceable
extracts over polished paraphrases: it also rejects invented titles and employers
without needing a second model to judge them. An answer with no supported lines
fails. Facts changed during generation cause the result to fail rather than
commit obsolete support.

Edits keep citations and pass the same grounding check. The owner adds new
information to the bank first. Bank changes do not automatically overwrite an
edited resume: the screen flags the change and hides unsupported lines, including
from copy and print. The owner chooses Write resume again.

The header reads the profile directly; it never asks the model for identity or
contact details. Copy and print run on the web only. Copy exports the header and
supported lines as plain text. Print / Save as PDF opens a text-only print
document and uses the browser's Save as PDF destination. It adds no PDF
dependency or remote service.

`packages/jobs/jobs/write-resume.test.ts` uses the scripted fake model and real
PGlite migrations. It proves saving, generation, CARL order, grounding, edits,
model failures and an answer with no supported lines. It also proves the rating
prerequisite and deletion. The browser journey `nothing-invented` checks the
disconnected resume state without a model key.
