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
   Summary, Experience (each role with its title, employer, location and
   dates, and its bullets), Projects (the side projects, then the projects of
   no employer), Education, Certifications and Skills. A refused line shows what the check
   refused and why. The posting's keyword coverage and a note about another
   resume at the same company follow.
4. **The facts behind a line.** The owner opens a line and sees the facts
   behind it. Each title, employer, date and number comes from those facts.
5. **Edit and keep.** The owner rewords a line, and the check holds it. The
   owner adds a line from a fact the coverage offers. The owner takes the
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
word, and that each number in a line stands in a fact under it. It downloads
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
writes the legal name, or the employer, then the location and the dates.
Experience holds the jobs only. A side role goes under Projects, before the
projects of no employer: its name, then `sideDetail`, the owner's part, its
link and its dates, so no line calls it an employer. The writer's
instructions say the same: a side project is never written as an employer or
a job. A bullet that cites a job's fact and a side project's fact is refused,
so no bullet with a side project's fact lands under Experience; see
[the resume check](./resume-check.md). The
schools and the certifications come from their bank records as they are,
private ones too, since only the owner sends a resume. Skills are the confirmed technologies of the projects behind the
bullets, the posting's first. On the web, the PDF (`resume-export-pdf.ts`, a
small writer with the standard Helvetica fonts) and the DOCX
(`resume-export-docx.ts`, WordprocessingML zipped with fflate) load on the
first press. Copy gives plain text. On a phone, Share opens the share sheet
with the text. `resume-coverage.ts` scores the posting's keywords on Lever
Talent Fit's 1, 0.5 and 0.

`packages/jobs/commands/edit-resume.test.ts`, `jobs/write-resume.test.ts` and
`contract/resume-grounding.test.ts` prove these rules with the scripted fake
model and SQLite in memory. `features/studio/components/resume-export.test.ts` proves the sections, the
PDF's reading order with pdf.js, the DOCX's structure and the coverage.
