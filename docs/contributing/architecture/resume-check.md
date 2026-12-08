# The resume check

Every resume line is held to the facts it names before the resume is
complete. [Decision 0013](../decisions/0013-raise-the-job-search-baseline.md)
lets a line reword its facts toward a posting, and hard invariant 4 still
holds: nothing invents a number, a title, a date or an employer. This page is
how the check holds both. The journey is
[the owner gets a resume](./owner-gets-a-resume.md).

| Question               | Answer                                                               |
| ---------------------- | -------------------------------------------------------------------- |
| What it holds          | Each resume line, written by the model or by the owner               |
| Against what           | The facts the line names, their roles and projects, and the profile  |
| When                   | Before a written resume is complete, and on each edit                |
| Where it runs          | On the server; the screen runs the rules again on the current bank   |
| What a refusal becomes | The fact as the owner wrote it, with the refused text and the reason |
| Proves                 | Hard invariant 4, with `nothing-invented` and the tests named below  |

## Sources

`groundingOf` in `packages/jobs/contract/resume-grounding.ts` gives the
sources of a line. They are the text of each fact it names, and the rows of
their projects and roles: the role's title, standard title, employer, legal
name, location and dates, the project's name, scope and confirmed
technologies. A side role adds one sentence more: that it is a side project
of the person's own, not an employer or a job. The model's check reads it,
and a role that turns into a side project, or back, changes the basis of
each reworded line about it. A job adds no such sentence, so the lines of
jobs keep their basis. A Summary line adds the profile's headline and pitch, and each
school and certification. An empty field adds nothing, so a line keeps its
basis until the owner fills a field of its sources. A project's own Context, Action, Result and
Learning text is not a source. The server and the screen build the sources
from the same records.

## Three gates

1. **Quote.** A line that starts a sentence of a fact it names and stops at a
   word end states nothing new. It passes without a model. Numbers stay
   whole, with their sign, range, ratio and bound, so "Did not lead" never
   becomes "lead" and 40 never comes out of "40%".
2. **Rules.** `claimProblem` in `contract/resume-claims.ts` refuses a reworded line when any of these is not
   in its sources: an amount (digits with their currency and magnitude, so
   "$1.2M" matches "$1.2 million" and "40%" matches "40 percent"), a spelled
   number or a word such as "doubled", a catalog technology (its spellings
   match, so "Postgres" stands for "PostgreSQL"; a related product does not,
   so a fact about AKS never lets a line say EKS or Kubernetes), a proper noun, acronym,
   capitalized month or title word. A posting's term for something the
   sources already say passes through a short list of the same things, such
   as "CI/CD" for "deploy pipeline". The reason names the word.
3. **Model.** Every reworded line that passes the rules goes to one call of
   the model with its sources and nothing of the posting. The answer is
   strict JSON: per line, `supported` or `adds` with the phrase. A missing
   answer, or a failed call, refuses the line. When unsure, the prompt says
   to answer `adds`.

The rules catch what a small model misses: any new number or name. The model
catches what the rules cannot read, such as a dropped "not" or a bigger
claim.

## Refusal

`storedLines` in `packages/jobs/service/resume.ts` puts the first fact a
refused line names, as the owner wrote it, in its place, with `refused`:
the text and the reason. A refused Summary line falls back to the headline
or a sentence of the pitch. A line that names a fact the bank lacks has
nothing to fall back to and is dropped. A run writes the lines only when the
bank and the profile did not change since it read them.

The same fallback fills a backed point of the posting that no kept line
answers: `coveredLines` adds its strongest fact as the owner wrote it, so it
needs no check. An adjacent line, written for a point the bank shows only
work near, meets every gate above like any other line: it may state only
what its facts say, so naming the posting's technology with no fact behind
it is refused. See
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
against. The screen shows a reworded line only while its sources hash the
same and still hold its claims. A quote shows while it still quotes. A line
that is `checking` shows only as "Checking…" and is left out of every
export. `mixProblem` holds which facts may share a line. A line that cites a
job's fact and a side project's fact together is refused (`mixesSideAndJob`)
when it is written or edited, and its first fact as written takes its place.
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

`packages/jobs/contract/resume-grounding.test.ts` holds the quote and the
rules. `packages/jobs/jobs/write-resume.test.ts` writes a resume with a
scripted model, where a line that adds a number is refused, falls back to
its fact and keeps the refusal, a skipped backed point gets its fact, and an
adjacent line that names AWS from no fact is refused. `packages/jobs/commands/edit-resume.test.ts`
holds the edits, the model's check after the commit, and the case with no
model. Open `service/resume.ts` for the prompts: a small model must still
follow them, so keep each rule short and keep the example.
