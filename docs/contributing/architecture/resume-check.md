# The resume check

Every resume line is held to the facts it names before the resume is
complete. [Decision 0013](../decisions/0013-raise-the-job-search-baseline.md)
lets a line reword its facts toward a posting, and hard invariant 4 still
holds: nothing invents a number, a title, a date or an employer. This page is
how the check holds both. The journey is
[the owner gets a resume](./owner-gets-a-resume.md).

| Question               | Answer                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| What it holds          | Each resume line, written by the model or by the owner                                           |
| Against what           | The facts the line names, their roles and projects, and the profile                              |
| When                   | Before a written resume is complete, and on each edit                                            |
| Where it runs          | On the server; the screen runs the rules again on the current bank                               |
| What a refusal becomes | One rewrite, then the slot's highest fact for a bullet or an unused profile sentence for Summary |
| Proves                 | Hard invariant 4, with `nothing-invented` and the tests named below                              |

## Sources

`groundingOf` in `packages/jobs/contract/resume-grounding.ts` gives the
sources of a line. They are the text of each fact it names, and the rows of
their projects and roles: the role's title, standard title, employer, legal
name, location and dates, the project's name, scope and confirmed
technologies. A side role adds one sentence more: that it is a side project
of the person's own, not an employer or a job. The model's check reads it,
and a role that turns into a side project, or back, changes the basis of
each reworded line about it. A job adds no such sentence, so the lines of
jobs keep their basis. A Summary line adds the profile's headline and pitch, each
school and certification, and the career envelope (`resume-career.ts`): one
attributed line per kept job (`Job: Title at Employer, dates`, excluding side
roles and roles marked `omit`), its confirmed technologies scoped by employer,
and each cited fact bound to its project, role title, employer and start date
(`Fact (Project, Title at Employer, start): ...`), so swapping titles or
projects between roles or employers changes the basis. A Summary citing only side or independent projects receives
side-project technologies only, never job headers, so non-job work cannot
claim an employer. So a summary of the career arc, such as
"Senior Software Engineer at Quillfeather Systems since Mar 2017", passes on
the server and the screen alike, and an invented title, employer, number or
technology is still refused. An empty field adds nothing, so a line keeps its
basis until the owner fills a field of its sources. A project's own Context, Action, Result and
Learning text is not a source. The server and the screen build the sources
from the same records.

## Four gates

1. **Quote.** A line that matches a whole cited fact or one complete
   sentence of it passes without a model. A final period is optional.
   A sentence fragment cannot use this shortcut, even if it only drops
   a trailing qualifier.
2. **Rules.** `claimProblem` in `contract/resume-claims.ts` refuses a reworded line when any of these is not
   in its sources: an amount (digits with their currency and magnitude, so
   "$1.2M" matches "$1.2 million" and "40%" matches "40 percent"), a spelled
   number or a word such as "doubled", a catalog technology (its spellings
   match, so "Postgres" stands for "PostgreSQL"; a related product does not,
   so a fact about AKS never lets a line say EKS or Kubernetes), a proper noun, acronym,
   capitalized month or title word. Digits inside names such as "E2E" do not
   count as amounts. Slash-joined terms can use individually grounded words,
   and lowercase verb phrases such as "to architect the …" do not claim a title.
   A posting's term for something the
   sources already say passes through a short list of the same things, such
   as "CI/CD" for "deploy pipeline". The reason names the word.
3. **Length.** A line the writer rewords may hold at most 32 words and 220
   characters, a summary sentence 30 words (`lengthProblem` in
   `packages/jobs/service/resume.ts`). The writer aims at 16 to 28.
4. **Model.** Every reworded line that passes the rules goes to one call of
   the model with its sources and nothing of the posting. The model reads
   each line clause by clause: who did the work, every qualifier such as "in
   a local warm benchmark" or "targeting", each "not", each cause, and the
   scope. The answer is strict JSON: per line, `supported` or `adds` with
   the phrase. A missing answer, or a failed call, refuses the line. When
   unsure, the prompt says to answer `adds`.

The rules catch what a small model misses: any new number or name. The model
catches what the rules cannot read, such as a dropped "not", a cause the
facts never state, or a bigger claim.

## Refusal

The writer's bullets come from planned slots, so code keeps each line's
facts. A slot refused by any gate, or that the writer skipped, is written
once more with its reason, in one call for all of them, and meets the gates
again (`writtenBullets` in `packages/jobs/service/resume-run.ts`). A refused
check call has no reason a rewrite could fix, so its lines fall back at once.
`storedLines` in `packages/jobs/service/resume.ts` replaces a line still
refused with a cited fact as written, carrying the refused text and reason:
the slot's highest fact, since a planned slot lists its facts highest first.
A Summary sentence gets one rewrite too; still refused, it uses an unused
sentence from the profile's headline or pitch, never a cited project fact.
If no profile sentence is available, the Summary line is dropped without
marking a bullet as refused. A run writes the lines only when the bank and
profile have not changed.

The same fallback fills a backed point of the posting that no kept line
answers: `coveredLines` in `packages/jobs/service/resume-points.ts` adds its
strongest fact as the owner wrote it, so it needs no check, and keeps the
resume within its 24 bullets. An adjacent line, written for a point the bank
shows only work near, meets every gate above like any other line: it may
state only what its facts say, so naming the posting's technology with no
fact behind it is refused. See
[every point of the posting](./owner-gets-a-resume.md#every-point-of-the-posting).

## The owner's edits

`jobs/edit-resume` runs the same gates. A quote saves at once. A line that
fails the rules is refused with its reason. Any other line saves as
`checking`, and `jobs/write-resume` runs the model's check after the commit,
since no command calls the model. A supported line stays. A refused one
falls back as above. With no model, a reworded edit is refused after the
commit. The index past the last line adds a line, which is how "Add a line
from fact F#" and "Add line from fact F#" under every point work.

## On the screen

Each stored line keeps `basis`, a hash of the sources it was checked
against. New hashes sort the sources so SQLite and IndexedDB agree even
when they return rows in different orders. The screen also accepts a
matching older, unsorted hash, and a Summary line's hash from before the
career envelope. In either case the sources must still hold
the line's claims. A quote shows while it still quotes. A line
that is `checking` shows only as "Checking…" and is left out of every
export. `mixProblem` holds which facts may share a line. A line that cites a
job's fact and a side project's fact together is refused (`mixesSideAndJob`)
when it is written or edited. A refused bullet falls back to a cited fact.
A bullet that cites facts of two roles, or of a role and a project of no
role, is refused the same way (`mixesParents`): the resume puts a bullet
under the parent of its first fact, so the other role's work would read as
work at this one, and the pooled sources of both would let a claim pass. A
Summary line may join roles. A stored line that breaks either rule, such as
one from before a role turned into a side project, never shows, so no bullet
with a side project's fact lands under Experience. The edit field runs `claimProblem` as the owner types.

A line that quotes a fact of the agent stats whole follows the fact: the
screen and every export show the fact's current text (`currentLine`), so the
daily refresh of the numbers never hides it and never leaves an old number
in it. A reworded line about such a fact hides once its numbers change, and
the screen counts the lines it hides that way. See
[the agent stats](./agent-stats.md#freshness-without-churn).

## What to read when changing it

`packages/jobs/contract/resume-grounding.test.ts` holds the quote and rules
tests, and `resume-grounding-summary.test.ts` holds the career envelope and
attribution tests. `packages/jobs/jobs/write-resume.test.ts`
writes a resume with a scripted model, where a line that adds a number is
written once more, falls back to its fact when refused again and keeps the
refusal, and a refused summary falls back to the profile or goes.
`packages/jobs/jobs/write-resume-points.test.ts` holds the points: a slot
refused twice falls back to its highest fact and code adds the backed point
it dropped. `packages/jobs/commands/edit-resume.test.ts` holds the edits, the
model's check after the commit, and the case with no model. Open
`service/resume.ts` and `service/resume-slots.ts` for the prompts: a small
model must still follow them, so keep each rule short and keep the example.
