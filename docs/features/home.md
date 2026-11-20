# Home

> Draft for the owner's review, 2026-11-20. Words are fixed in [the glossary](../glossary.md).

## What it is

Home is the front door of the studio. It has one chat input and a few canned actions. The Home
chat is the main way the owner adds to the knowledge bank.

The owner should be able to do the common things from one place without learning the screens. The
owner types what they want, or picks a canned action.

## What the owner can do

- Type or speak a message, and "Send".
- Pick a canned action: "Add a project", "Add a job", "Add a source" or "Show new jobs".
- Answer a question for you.
- Read what the studio added to the bank after each message.
- Read what the studio finished since the last visit.
- "Start over".
- "Export everything", and "Delete everything".

## Rules

### What the Home chat does

- A model writes each reply. Home shows that the studio is writing. A reply is not listed under
  what finished.
- The Home chat does five things.
  1. It writes what the owner says about their work into the bank.
  2. It takes a correction, such as "2 years, not 4".
  3. It adds a job when the owner pastes a link or a posting.
  4. It answers a question about the bank or about a job, such as how the owner fits it.
  5. It opens the screen that the owner asks for.
- The Home chat is for the owner's work and job search. It declines anything else.
- The Home chat deletes nothing. It opens the screen where the owner does that.
- The studio asks one question at a time, and it does not flatter.

### Canned actions

- A canned action starts one task in the Home chat. It does nothing that a typed message cannot
  do.
- "Add a project" asks for the four parts in order: Context, Action, Result, Learning. The studio
  asks one question for each part. The owner can skip any part.
- "Add a job" asks for a link or a posting.
- "Add a source" asks for text, a file, a repository or a link.
- "Show new jobs" shows the newest found jobs with their scores.

### What goes into the bank

- The studio writes what the owner says into the bank with no review step. Each such fact is a
  told fact and keeps the owner's words behind it.
- Under a reply, Home lists each fact that the studio added or changed. The owner can undo each
  one, or mark it "Private".
- A new fact is in the bank at once. The [public page](public-page.md) can use it unless it is
  marked "Private".
- Code checks each number in a fact that the Home chat adds. The number must stand in the owner's
  own message. Otherwise the studio does not add that fact, and says so.
- When the studio cannot tell which role or project a fact belongs to, it asks.

### Questions for you

- The studio asks about what the bank lacks: a role with no project, a project with an empty
  part, and an answerable gap from a fit rating.
- The studio shows one question for you at a time, above the input, and says why it asks.
- A question asks for more of the story. It never asks whether something the owner said is true.
- "I don't know" is an answer. The studio does not ask the same question again.

### What finished

- Home names each finished piece of slow work once, such as a resume that is ready or new jobs
  that the studio found.

### Starting over

- "Start over" clears the messages. The studio asks first. The profile, the bank and the jobs
  stay.

### Export and delete

- "Export everything" gives the owner one copy of all that the product holds. That is the
  profile, the bank with its sources, the Home chat, the jobs with their fit ratings and resumes,
  and the watched companies.
- "Delete everything" removes all of it, and the public page then shows nothing. The studio asks
  first, and the owner cannot undo it.

## Open questions

1. Are these four the right canned actions to start with?
2. Should the Home chat keep one running conversation, or start a new one on each visit?
3. Should the owner be able to speak a message from the first build, or is typing enough?
