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

Code plans the resume, and the model only words it. [The resume check](./resume-check.md)
holds each line before the resume is complete, and on each edit. A refused
line becomes the fact as the owner wrote it, with the refusal. An answer
with no supported bullet fails, and so does a run whose bank or profile
changed meanwhile.

### The plan

`planResume` in `packages/jobs/service/resume-plan.ts` picks the facts of
each bullet before any model call, from the bank and the fit rating, so the
same inputs give the same plan. It never calls a model.

- **Roles and budgets.** `jobBudget` in `packages/jobs/service/resume-budget.ts`
  sets each role's budget. A role marked `omit` gives no fact. Each other job
  with a fact gets a budget of bullets: `primary` 4 to 5, `concurrent` 3 to 4,
  `early` 1. An unmarked role of 18 months or more that ended within 30
  months of the latest role counts as primary; one with no confirmed software
  technologies (when the bank has them) or that ended more than 8 years
  before the latest role decays to early (1 bullet); an older one within 8 years
  of two years or more gets 2 to 3, a shorter one 1 to 2. A side role or a project of no role
  gets at most 1, or 1 to 2 when the bank holds no job. When the minimums
  pass the 24 bullets of a resume, they scale down; no plan holds more.
- **Altitude and clusters.** `resume-altitude.ts` ranks each fact by the
  owner's `tier` first (`impact`, `architecture`, `implementation`, `ops`),
  else by the bank's own signals: the project's reach, team and partners,
  words of scale and leading, and a penalty for commit-log trivia such as "local
  warm benchmark" or "PR #". A slot holds 1 to 3 facts of one project that
  share their words, the highest first, so a bullet tells one accomplishment.
  A fact of the agent stats stays alone, since a bullet quotes it whole.
- **Allocation.** Each recent primary or concurrent role first reserves its
  top two clusters, so its flagship work survives keyword matches. Then the
  backed points, then the adjacent ones, walk in the order required, duty,
  preferred, the fewest matching roles first. A point that a chosen slot
  shows already costs nothing. Otherwise it takes the best cluster of the
  newest role with room, less a load penalty, so a rare older skill claims
  its newest role and a common one spreads out. A side project takes a point
  only when no job can. Last, each job below its minimum takes its highest
  clusters left, so the whole work history shows. A topic that a newer role
  covers, such as a design system or A/B testing, counts against an older
  role's cluster, so each role shows a different strength.

Each slot carries its ID, its role or project, its fact IDs and texts, the
project's confirmed technologies, and the points it answers.

### The writer

`writtenBullets` in `packages/jobs/service/resume-run.ts` sends the slots to
the model in small calls at once: a role with 3 or more slots gets a call of
its own, and smaller roles share calls of at most 8 slots, so a resume of 8
roles makes 3 or 4 calls of a few kilobytes each, never the whole bank
(`writerGroupsOf` in `resume-slots.ts`). A call reads only its slots: the
role and project rows, the technologies, the facts and the points. The
answer names each slot by its ID, and code attaches the slot's fact IDs and
narrows them (`narrowedDraft` in `resume-judge.ts`) to the facts the line
actually expresses before verification, validating the full kept source set so
the verifier always checks the exact stored sources and an unmentioned fact
never credits a point. A daily measure takes no call:
its fact goes in whole. A bullet tells one accomplishment in 16 to 28 words,
outcome first when the facts hold one. A line refused by the rules, its
length or the model's check, or a slot the writer skipped, gets one rewrite
with the reason, in one call for all of them; refused again, it becomes its
slot's highest fact as written. A call that fails leaves its slots as their
facts, and when every call fails the run fails.

`writtenSummary` writes the summary last, in one small call that reads the
kept bullets, the jobs the resume keeps with their dates, the earliest start
month, the headline and pitch, the schools and certifications, and the
rating: one continuous line (1 or 2 sentences with no line breaks) and at most
45 words that argue for the target role. It cites the bullets it draws on; an
unknown bullet ID triggers the rewrite rather than dropping the summary. A
refused summary gets one rewrite, then falls back to an unused profile sentence
within the 45-word cap, or goes; it never becomes a project bullet. Summary
quotes obey the same length limits. The writer reads `howIWork` and `voice` for tone and cadence (varying bullet lengths, cutting stacked participial `-ing` tails and repeated `"across"` lists, and enforcing deterministic `outward-voice` anti-slop bans in `prose-slop.ts`), while keeping `voice` out of factual grounding sources so meta instructions never authorize claims.
Every export joins the summary into one continuous paragraph with no line breaks.

### Strict 100% human-written verification

When `PANGRAM_API_KEY` is configured on the API Worker (`packages/jobs/service/pangram.ts` and `packages/jobs/service/resume-human.ts`), every autogenerated resume—both `general` and job-targeted—must score 100% human-written (`fraction_human === 1`, zero AI or AI-assisted segments, and zero non-human or humanized windows) on its rendered export text (`resumeText(document)`). If Pangram flags any window, `enforceStrictlyHumanResume` runs up to two targeted human-voice rewrite rounds on only the flagged slots or summary, re-verifying every rewritten line through the full four-gate grounding check and `coveredLines` point coverage before re-checking with Pangram. A run that still scores below 100% human-written (or hits a Pangram API failure such as `402` `key-refused`) fails closed and preserves the previous `ready` lines untouched.

### Every point of the posting

Each point of the fit rating, from `pointsOf` in `contract/fit-checks.ts`,
reaches the writer on the slot whose facts show it:

- **Backed:** found in the rating. The plan gives it a slot that cites one
  of its facts, and one slot may answer several points.
- **Adjacent:** unclear in the rating. The slot states the near work exactly
  as its facts say, and never claims the point: "Ran production services on
  Azure (AKS, Functions)" from an Azure fact when the posting asks for AWS.
  The resume check holds the line like any other, so a line that claims AWS
  from an Azure fact is refused, and so is a line that names EKS from a fact
  about AKS.
- **Not shown:** missing, or with no fact the bank holds now. No slot names it.

Code makes sure, not the model. After the writer, `coveredLines` in
`service/resume-points.ts` walks the backed points. A slot refused twice
falls back to its highest fact, which may not be the point's, so a point no
kept bullet cites a fact of gets its strongest fact, as the owner wrote it:
a fact with a number first, by `strongestFirst`, never one of a role marked
`omit`. The bullets stay within 24 and within each role's budget ceiling: a role at
its ceiling replaces its own spare backfill bullet rather than overflowing,
and at the 24-bullet cap replacement never drops another role below its
minimum, or the point stays open. A Summary line answers no point, since it sits under no role and
feeds neither Experience nor Skills. Adjacent and missing points never get a
line from code. Nor does any point of a rating whose `bankVersion` is not
the bank's now: its facts may no longer say its points.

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

`packages/jobs/contract/resume-document.ts` builds one structure that the
screen and every export read: the header from the profile, then Summary,
Experience, Projects, Education, Certifications and Skills. Each bullet sits
under the role of the first fact it names. The role's title, employer and
dates come from the bank record: `roleTitle` puts the standard title first,
with the employer's own title after it where they differ, and `roleDetail`
writes the employer, then the location and the dates. A legal name that holds
the employer, such as "Acme, Inc.", replaces it; one that differs, such as
the parent that bought it, follows it: "OpenSlate (DoubleVerify)".
Experience holds the jobs only, newest first (placing an overlapping
`concurrent` venture directly after its `primary` or active non-concurrent role
so an ongoing parallel venture never leads ahead of the main job), each one
even with no bullet, since a timeline with gaps reads as hidden work. A resume
with no bullet lists no job. A role's `resumeRole` (`resumeRoles` in `packages/bank/contract/bank.ts`)
is `primary`, `concurrent`, `early`, `omit` or '' for not marked; `omit`
keeps the role and its bullets off. A fact's `tier` (`impact`,
`architecture`, `implementation`, `ops` or '') ranks its facts in the plan,
and changes no export. Both came with the additive migration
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
including private ones on resumes written for a job. Skills are the confirmed technologies of the projects behind the
bullets, ordered by the posting's technologies first, then technologies named in
kept Summary or Experience bullets, then remaining Experience project chips,
then side-project chips, at most 24 (`skillLimit`). A name the catalog
lacks stays off unless the posting asks for it. `skillGroupsOf` groups them
by catalog kind into one line each: Languages, Frameworks & Libraries, Data &
Platforms, and Cloud & Tools, which takes a posting's name the catalog lacks.
`headerOf` prints ten plain digits of a phone as "(914) 907-3990". On the web, the PDF (`resume-pdf.ts`, a small writer with the standard
Helvetica fonts that steps through three ATS-safe densities—0.75 in to 0.5 in
margins, 10pt to 9pt body—to fit near-one-page resumes cleanly on one page
without orphaning headings or role headers), the DOCX (`resume-export-docx.ts`,
WordprocessingML zipped with fflate) and Resumx Markdown
(`resume-export-resumx.ts`, ready for `resumx` rendering) load on the first
press. Copy gives plain text. On a phone, Share opens the share sheet
with the text. `resume-coverage.ts` scores the posting's keywords on Lever
Talent Fit's 1, 0.5 and 0, and works out every point.

`packages/jobs/commands/edit-resume.test.ts`, `jobs/write-resume.test.ts` and
`contract/resume-grounding.test.ts` prove these rules with the scripted fake
model and SQLite in memory. `packages/jobs/service/resume-plan.test.ts`
proves the plan: every job the resume keeps shows and an omitted one gives
no fact, a rare older skill claims its newest role without stuffing the
newest one, a topic a newer role covers counts against an older role, a
flagship fact survives keyword matches, and each slot holds 1 to 3 facts of
one project. `jobs/write-resume-points.test.ts` proves the points: a skipped
or refused slot gets one rewrite, an adjacent line that cites its facts
stays, and a backed point that a twice-refused slot dropped gets its fact
from code. `jobs/write-resume-slots.test.ts` proves the parallel calls.
`features/studio/components/resume-export.test.ts` proves the sections, the
PDF's reading order with pdf.js, the DOCX's structure, the coverage and every
point, after an edit too.

## The public general resume

Profile links to one general resume in Studio at `/studio/profile/resume`.
It uses the same line editor, citations and exports as a job resume. The
owner starts the write, which uses the same `Resume` record under the
reserved ID `general`. No posting or rating is needed. The planner chooses
career evidence without posting points and the prompts use the profile
headline and pitch to guide the whole career arc.

`publicBankRecordsOf` filters the bank before the writer or a line check
sees it. A private role or project also hides its descendants. Private
facts, schools and certifications stay out. The API route `GET /public/resume`
reads that same general record, the current public bank and the current
public profile on every request. It leaves out checking, refused, Learning
and no-longer-grounded lines. A resume that is not ready, has no current
public lines or belongs to an unnamed profile returns `{ resume: null }`.
The route returns only document text and section fields, with no IDs or sync
metadata, and sends `Cache-Control: no-store`.

The public page shows `Resume (PDF)` when that read finds a resume. An
unavailable read leaves the page up without the link. `/resume.pdf` reads the
same API route on every request and uses the same Helvetica PDF renderer as
Studio. It serves the PDF inline, returns 404 when there is none, and returns
503 with `Retry-After: 30` when the API is unavailable. No PDF file is stored.
