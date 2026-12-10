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
3. **The resume.** The head shows the name and the contact details. Then
   Summary, Experience (each job with its title, employer, location and
   dates, and its bullets; a job with no bullet keeps its row, so the work
   history has no gap), Projects (the side projects, then the projects of
   no employer), Education, Certifications and Skills. A refused line shows what the check
   refused and why. Every point of the posting, the posting's keyword
   coverage and a note about another resume at the same company follow.
4. **Every point.** Each required and preferred qualification and each
   responsibility of the posting, with its kind and the lines that answer
   it, and the facts behind them. The top says "Every box checked" when the
   bank backs each point and a line answers each, or "N of M points" with the
   adjacent ones as partial. A backed point with no line, as after an edit,
   offers "Add line from fact F3". An adjacent point shows the line that
   states the work near it. A point no fact backs says "No fact backs this
   yet" and leads into the bank. The owner applies only where they can
   claim every box.
5. **The facts behind a line.** The owner opens a line and sees the facts
   behind it. Each title, employer, date and number comes from those facts.
6. **Edit and keep.** The owner rewords a line, and the check holds it. The
   owner adds a line from a fact that every point or the coverage offers. The owner takes the
   resume as a PDF, a DOCX or plain text.

## States

- **Waiting for the resume.** The resume comes from model work on the server.
  It reaches the job as a record when the work ends.
- **Empty bank.** The resume holds only what the bank holds. It adds no title,
  employer, date or number to fill the space.
- **Error.** When the model work fails, the job says that its resume failed,
  and why. The studio never shows a line without its facts.
- **Offline.** The job opens with the resume that the device holds. A new
  resume needs the server.

## Proves

When the model is connected, the journey `nothing-invented` writes the resume
of a rated job. It checks that each fact under a line is a bank fact word for
word, and that each number in a line stands in a fact under it. It reads
every point, and checks that no backed point is left without a line and that
each fact under a point's line is a bank fact. It downloads
the PDF and the DOCX, and reads the PDF's text in order. See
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

The model rewords the bank's facts toward the posting and names the facts of
each line. [The resume check](./resume-check.md) holds each line before the
resume is complete, and on each edit. A refused line becomes the fact as the
owner wrote it, with the refusal. An answer with no supported bullet fails,
and so does a run whose bank or profile changed meanwhile.

### Every point of the posting

The writer reads every point of the fit rating, from `pointsOf` in
`contract/fit-checks.ts`: the required and preferred qualifications and the
duties. `pointLinesOf` in `service/resume-points.ts` writes them into the question
in three groups, each fact as its short ID, the newest role's first:

- **Backed:** found in the rating, with the facts behind it. At least one
  bullet must cite at least one of its facts. One bullet may answer several
  points, so the resume keeps within its 24 bullets.
- **Adjacent:** unclear in the rating, with the facts near it. The writer may
  give it at most one bullet in each role, or a share of one, which states
  the near work exactly as its facts say, the most recent and most
  production-grade first. Evidence from two roles stays in two bullets, each
  under its own role, or goes in the Summary: "Ran production services on
  Azure (AKS, Functions)" under the current role, and "Deployed batch
  workloads on AWS" under the earlier one. A line names the posting's term
  only when a cited fact does. The resume check holds the line like any
  other, so a line that claims AWS from an Azure fact is refused, and so is a
  line that names EKS from a fact about AKS.
- **Not shown:** missing, or found or unclear with no fact the bank holds
  now. The writer writes nothing about it.

Code makes sure, not the model. After the check, `coveredLines` walks the
backed points. A point that no kept bullet cites a fact of gets its
strongest fact, as the owner wrote it, through the fallback of a refused
line: a fact with a number first, by `strongestFirst`. A Summary line
answers no point, since it sits under no role and feeds neither Experience
nor Skills. The line goes in by its fact, even when another line holds the
same sentence from another fact. So no backed point is left off, and the
added line states nothing new. Adjacent and missing points never get a line
from code. Nor does any point of a rating whose `bankVersion` is not the
bank's now: its facts may no longer say its points.

`pointCoverageOf` in `resume-coverage.ts` works out the "Every point" view
on the device from the rating's points and the factIds of the lines the
current bank supports. It is never stored, so it follows each edit and each
added line. A bullet answers a point only when it cites one of its facts; a
Summary line answers none. An unclear point is adjacent, never checked,
whatever cites it. When the bank changed since the rating, the view says
"Your bank changed since this rating. Rate again before relying on Every
point." and never says "Every box checked". A rating from before the duties
shows its qualifications only, and the view says that "Rate again" adds
them.

The owner edits one line at a time, by its index, and adds a line at the index
past the last one. When the bank changes, the screen flags it and hides each
line that the current bank does not support. Every export leaves them out
too, and an edit of another line keeps them.

`features/studio/components/resume-export.ts` builds one structure that the
screen and every export read: the header from the profile, then Summary,
Experience, Projects, Education, Certifications and Skills. Each bullet sits
under the role of the first fact it names. The role's title, employer and
dates come from the bank record: `roleTitle` puts the standard title first,
with the employer's own title after it where they differ, and `roleDetail`
writes the employer, then the location and the dates. A legal name that holds
the employer, such as "Acme, Inc.", replaces it; one that differs, such as
the parent that bought it, follows it: "OpenSlate (DoubleVerify)".
Experience holds the jobs only, newest first, each one even with no bullet,
since a timeline with gaps reads as hidden work. A resume with no bullet
lists no job. A role's `resumeRole` (`resumeRoles` in `packages/bank/contract/bank.ts`)
is `primary`, `concurrent`, `early`, `omit` or '' for not marked; `omit`
keeps the role and its bullets off. A fact's `tier` (`impact`,
`architecture`, `implementation`, `ops` or '') is stored for the writer and
changes no export yet. Both came with the additive migration
`resume_meta`, so a row stored before reads as ''. A side role goes under Projects, before the
projects of no employer: its name, then `sideDetail`, the owner's part, its
link and its dates, so no line calls it an employer. The writer's
instructions say the same: a side project is never written as an employer or
a job. A bullet keeps to the facts of one role, or of one project of no
role, and one that joins two is refused, so no bullet with a side project's
fact lands under Experience, and no earlier role's work reads as work at the
current one; see
[the resume check](./resume-check.md). The
schools and the certifications come from their bank records as they are,
private ones too, since only the owner sends a resume. Skills are the confirmed technologies of the projects behind the
bullets, the posting's first, at most 24 (`skillLimit`). A name the catalog
lacks stays off unless the posting asks for it. `skillGroupsOf` groups them
by catalog kind into one line each: Languages, Frameworks & Libraries, Data &
Platforms, and Cloud & Tools, which takes a posting's name the catalog lacks.
`headerOf` prints ten plain digits of a phone as "(914) 907-3990". On the web, the PDF (`resume-export-pdf.ts`, a
small writer with the standard Helvetica fonts) and the DOCX
(`resume-export-docx.ts`, WordprocessingML zipped with fflate) load on the
first press. Copy gives plain text. On a phone, Share opens the share sheet
with the text. `resume-coverage.ts` scores the posting's keywords on Lever
Talent Fit's 1, 0.5 and 0, and works out every point.

`packages/jobs/commands/edit-resume.test.ts`, `jobs/write-resume.test.ts` and
`contract/resume-grounding.test.ts` prove these rules with the scripted fake
model and SQLite in memory, `jobs/write-resume.test.ts` the points too: a
backed point the writer skipped gets its fact from code, an adjacent line
that cites its facts stays, and one that claims the posting's term is
refused. `features/studio/components/resume-export.test.ts` proves the sections, the
PDF's reading order with pdf.js, the DOCX's structure, the coverage and every
point, after an edit too.
