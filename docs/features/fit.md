# Fit

> Draft for the owner's review, 2026-11-20. Words are fixed in [the glossary](../glossary.md).

## What it is

A fit rating is the studio's judgement of the owner against one job. It holds a score, a
recommendation, a scorecard, the strengths, the gaps and a confidence.

The owner should spend effort on the jobs they can win. A fit rating says how strong the case is
and shows the facts behind it. It also tells the owner what to add to the bank next.

## What the owner can do

- Read the fit rating on a job.
- Open the fact behind a strength.
- Answer an answerable gap.
- "Rate again".

## Rules

### What a fit rating holds

- The score is one whole number from 1 to 10.
- The recommendation is one word: Apply, Maybe or Skip.
- The scorecard has six lines. Each line has a rating of Strong, Partial, Weak or Unknown, and
  one sentence that says why.
- The strengths say what in the bank answers the job.
- The gaps say what the job asks for and the bank does not answer.
- The confidence is High, Medium or Low. Beside it, the rating says what was too thin to judge:
  the bank, the posting, both or neither.

### The scorecard

| Line | The question it answers |
| --- | --- |
| Level | Is the job at the level the owner has worked at? |
| Kind of work | Is the daily work what the owner has done? |
| Field | Does the owner know the field the company works in? |
| Company | Does the owner know companies of this size and stage? |
| Requirements | Does the bank answer what the posting requires? |
| Your preferences | Does the job meet what the owner is looking for? |

### How the studio makes it

- The studio rates every found job and every job the owner adds, without being asked. This is
  slow work.
- A model makes the fit rating. It reads the posting, the company, the
  [preferences](jobs.md) and the bank.
- Each strength cites at least one fact. Code checks that each cited fact is in the bank. The
  studio drops a strength that cites none.
- The instruction to the model says that a word the posting and the bank share is not a strength
  by itself.
- The studio stores a fit rating. The same rating shows until the owner chooses "Rate again".
- When a fact that the rating cites has changed since, or the posting has, the rating says so.

### Gaps

- Each gap is an answerable gap or a real gap.
- An answerable gap is one that the owner may be able to close by telling more. The studio makes
  it a question for you on [Home](home.md). The answer goes into the bank.
- A real gap is one that the owner's work does not cover. The studio says so plainly.
- The studio never hides a real gap to raise a score.

## Open questions

1. Are the six lines of the scorecard the right six?
2. A model makes the score, so two runs can differ. The studio stores the first one. Is that
   acceptable?
