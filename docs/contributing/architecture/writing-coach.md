# The writing coach and its grounding

The studio helps the owner write their own work more strongly. It never writes
it for them. A plain list says what a recruiter or a parser looks for and does
not find. A suggestion of stronger wording keeps only what the project already
says. Nothing changes until the owner accepts. This page covers item 3 of
[decision 0013](../decisions/0013-raise-the-job-search-baseline.md).

| Question    | Answer                                                                                |
| ----------- | ------------------------------------------------------------------------------------- |
| User        | The owner, in the studio                                                              |
| Goal        | Bank text that recruiters and parsers read well, still in the owner's own words       |
| Features    | Knowledge bank                                                                        |
| Proves      | Hard invariant 4: a suggestion never adds a number, a title, a date or an employer    |
| Needs       | The model seam ([model](./model.md)), the outbox, and `isGrounded` in `packages/bank` |
| Not covered | The resume's own check, in [the resume check](./resume-check.md)                      |

## The plain checks

`packages/bank/contract/coach.ts` holds plain functions. The studio runs them on
each render and needs no model:

| Check                       | When it shows                                                                  | Source                                                 |
| --------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------ |
| `result-measure`            | The Result holds no number and no word of measure, such as "doubled"           | Google's X-Y-Z formula                                 |
| `action-we`                 | The Action says "we" and never "I"                                             | Amazon: "'I' is better than 'we'"                      |
| `vague-verb:<part>`         | A part or a fact says "helped", "worked on", "responsible for" and so on       | Amazon and Google, on owned outcomes                   |
| `defensive-phrasing:<part>` | A part or a fact uses defensive prototype wording such as "just a prototype"   | Plain, non-apologetic scope framing                    |
| `admin-framing:<part>`      | An AI rollout reads like IT seat administration ("administered", "seat admin") | AI engineering, enablement, and governance framing     |
| `learning-personal`         | The Learning does not speak as "I" or name a change                            | Amazon's "What did you learn?", Microsoft's Reflection |
| `scope`                     | No team size, no partner teams and no reach                                    | Google: "How big was the team?"                        |
| `standard-title`            | A role has no industry-standard title                                          | Microsoft's parser matches on titles                   |
| `date-overlap`              | Distinct jobs overlap without concurrent, omit, or contract/consulting framing | Recruiter screen hygiene on concurrent dates           |

The `big-org-recruiter` skill holds the sources. Each check has a plain fix in
those terms. The role screen and the project screen show the list as "Writing
coach".

## A suggestion

1. The owner presses "Suggest stronger wording" under a CARL part or a fact.
   The command `bank/suggest-wording` waits for the server. It stores a
   `WordingSuggestion` as `writing`, with `original`, the text it read. Then
   it queues the job `bank/suggest-wording`. A text that is empty is refused.
2. After the commit, the job asks the model through `Model.ask`. The prompt
   holds the project as data: the name, the four parts, the scope, the
   confirmed technologies and every fact, private ones too, since only the
   owner sees a suggestion.
3. The job holds the answer against the same sources with `isGrounded`. It
   stores a text that passes as `ready`. Every other answer is stored as
   `failed`, with an empty text and a `problem`: `not-connected`,
   `ungrounded`, `unchanged` or `unreadable`. A text that fails the check
   never reaches the device.
4. The studio shows a `ready` suggestion in an editable field, with Accept and
   Dismiss. Cmd+Enter accepts. `bank/accept-suggestion` writes the owner's
   text into the part or the fact, and deletes the suggestion in the same
   transaction. The accepted text is the owner's own writing, so it takes no
   check.
5. A suggestion is stale once the owner's text differs from `original`, even
   while it is writing. `currentSuggestion` leaves it out, and a new request
   replaces it.

One text holds one suggestion: its ID is `<part>:<recordId>`. A delete of a
fact, a project or a role deletes its suggestions. No public read takes a
suggestion.

## The grounding check

`groundingProblems(text, sources, original)` in
`packages/bank/contract/grounding.ts` lists each thing a rewording adds. It is
strict on purpose. A fine rewording that it refuses costs one suggestion. An
invented claim that it passes costs the owner's trust. The check refuses a
text that does any of these:

- **A number.** Each number must stand in a source. "1,200" and "1200" match.
- **A quantity or a date in words.** "Halved", "three", "March" or "quarter"
  each need a source that says them.
- **A technology.** The catalog matcher must find each one in the sources too.
- **A name.** A word with a capital letter after the first word of a
  sentence, such as an employer, needs a source.
- **A title or a lead.** "Senior", "led", "managed" or "owned" each need a
  source.
- **Any other new word.** Each word must stand in a source, with a rough stem:
  "migrated" meets "migration". The only exceptions are joining words and a
  short list of plain verbs, `plainVerbs`, such as "built" and "shipped". The
  prompt names the same verbs.
- **"I" for "we".** The rewording may not say "I" when the original does not.
- **A lost "not" or lost shared credit.** A rewording keeps a negation, and a
  word such as "helped", when the original holds one.

The check reads words, not meaning. So the owner still reads each suggestion
before it changes anything.

The resume has its own check, [the resume check](./resume-check.md). It holds
a line to the facts it names, with a model's second look. A suggestion has no
facts to name: it rewrites the owner's own text, so it is held to the whole
project, and the word rule above stands in for the model's look. A role's
standard title, legal name and location, and a project's scope, are sources of
both checks.

## Story tags

The coach does not tag a project with the values it shows. Interview prep is
under "Later, not now" in [project intent](../project-intent.md). No feature
reads such tags today, and a field with no reader is
[speculative code](../../principles/delete-off-the-common-path.md).

## Proves

- `packages/bank/jobs/suggest-wording.test.ts` runs the command, the job and
  the accept with a scripted model. A suggestion that adds a number, a title
  or a technology is stored as `ungrounded`, with no text.
- `packages/bank/contract/grounding.test.ts` holds each rule of the check.
- `features/studio/components/coach-parts.test.tsx` accepts a suggestion on
  the screen, and the Result takes its text.
- `features/studio/journeys/bank-on-server.journey.ts` shows the coach's list
  on a role and a project, and the list following the owner's words.
