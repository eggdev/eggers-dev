# 0013: Raise the job-search baseline, with every claim still from the bank

- **Status:** accepted
- **Date:** 2026-12-01

## Context

The owner applies to jobs and gets little traction. They want the
foundations of the search held to the standard that large companies'
recruiters and applicant tracking systems expect, so that the tooling is
never the reason. Two limits stood in the way:

- A resume line had to copy whole sentences of one fact, so it could not use
  the words of the posting.
- The studio pulled jobs only from the companies that the owner watches, and
  [project intent](../project-intent.md) listed a wider search under "Do not
  optimize for".

## Decision

The owner decided on 2026-12-01:

1. **No fact is ever made up.** Each claim in a resume, a fit rating or any
   other output comes from the bank. Before a generated resume is complete,
   each line is checked against the facts that it names, and a line that
   states more than they hold is refused. Hard invariant 4 still holds.
2. **A resume line may reword its facts.** It may change their order, their
   words and their length to match the posting, as long as it passes the check
   in item 1. A line can not add a number, a title, a date, an employer, a
   skill or a technology that the facts do not hold.
3. **The owner's own writing in the bank may get better.** The studio may
   suggest stronger wording for a project or a fact. The owner accepts each
   suggestion, and nothing changes without that.
4. **Job discovery grows past the watched companies over time.** The owner
   wants to find companies that they do not know, with roles that fit them.

## Consequences

- The resume check moves from "the same sentences as one fact" to "nothing
  past what the named facts hold". The check stays on the server, and a
  journey proves it.
- A wider job search needs sources past the boards of watched companies, and
  a limit on how much it reads and rates. Each new source states its limit.

**Revisit if:** a resume or fit line ever states something that the bank does
not hold. Then the check is tightened before anything else ships.
