# Project intent

Eggers.dev holds one body of information about its owner: a profile and a
knowledge bank of the owner's work. A public page shows the profile and answers
a visitor's questions from the bank. The studio is where the owner adds to the
information, pulls jobs, rates fit and gets resumes.

The core idea is that there is one copy of the information. The owner tells
their work once, and every surface reads the same rows.

The [product documents](../product/index.md) say what each feature is and what
it produces.

Read this file before you make a product decision. When other docs or code
conflict with it, this file states the intent.

## Setup choices

The owner reviewed these choices on 2026-11-20. They record scope. They do not
say what is built.

| Choice                          | Selection                                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| App access                      | Mixed. The public page is open to anyone. The studio is private.                                                |
| Authentication                  | Off in the app. Cloudflare Access is the gate in front of the studio. One owner.                                |
| Multi-tenancy                   | Off                                                                                                             |
| MCP server                      | Off. [Decision 0012](./decisions/0012-no-notes-package-and-no-mcp-endpoint.md) removed the template's endpoint. |
| Third-party API and API tokens  | Off                                                                                                             |
| Billing and usage metering      | Off                                                                                                             |
| AI features                     | On: the Home chat, the public chat, the fit rating, the resume and interview prep                               |
| File uploads and object storage | Off                                                                                                             |
| Email, push or SMS              | Off                                                                                                             |
| Background jobs and schedules   | On: the hourly pull of job boards, the reads of the job sources, and the model work                             |
| Search beyond ordinary filters  | Off                                                                                                             |
| Product analytics               | Off                                                                                                             |
| Feature flags                   | Off                                                                                                             |
| Inbound webhooks                | Off                                                                                                             |
| Platforms and profiles          | Web, with the Effect UI app that `apps/web` ships. Native is later.                                             |
| Hosting                         | Cloudflare. Secrets live in 1Password.                                                                          |
| Repository access               | Public. No outside contributions.                                                                               |
| Static analysis                 | Auto, as `sast: auto` in `clutch.yaml`. It runs CodeQL on a public repository.                                  |

Cloudflare runs all the code and holds all the data: an API Worker and one
Durable Object with SQLite. The model is DeepSeek V4.1 Flash on Cloudflare
Workers AI, called through the Cloudflare AI Gateway, and Claude Haiku is the
optional second provider. See
[decision 0009](./decisions/0009-durable-object-sqlite.md) and
[decision 0014](./decisions/0014-deepseek-on-workers-ai.md).

## Owner

Brendan Eggers owns the product. An agent reaches the owner in a thread of the
T3 project `eggers-dev`.

Work that is not done lives in [GitHub Issues](https://github.com/eggdev/eggers-dev/issues).
Docs never hold status.

## Who this is for

| User    | Goal                                                                        |
| ------- | --------------------------------------------------------------------------- |
| Owner   | Keep a true account of their work, and use it to find and win the next job. |
| Visitor | Learn what the owner has done, by asking a question on the public page.     |

Nobody pays, and nobody is invited. The product has one owner. A second owner
is not planned.

The owner is one software professional who looks for work in English. A
visitor is anyone with the link, such as a hiring manager or a peer. Every
screen is in English.

Optimize for:

- The owner adds their work by talking or in a guided interview. The Home chat
  takes plain words and turns them into facts and career-direction updates.
- The owner trusts every output. A resume, a fit rating and interview prep say
  only what the bank holds, and each claim names its facts.
- A visitor gets a direct answer in the owner's voice, and a plain "I don't
  know" when the bank has none.
- The owner sees the best jobs first, with the reason and the problem each role
  exists to solve.
- The owner prepares for interviews with likely questions grounded in their own
  projects and learning facts.
- The owner finds a fitting job early, also at companies they do not know yet.
  See [0013](./decisions/0013-raise-the-job-search-baseline.md).
- A resume reads well to a recruiter and to an applicant tracking system, and
  each line still comes from the bank.

Do not optimize for:

- More than one owner, teams, plans or payments. The product serves one person.
- A separate public copy of the information. The public page reads the same
  rows as the studio.
- Rules about how a feature works inside. The product documents state what a
  feature produces.

Later, not now:

- Outreach: finding a person at a company and drafting a message to them.
- A native app for iOS and Android.
- Sources: files and links that the studio reads for facts.
- A spoken voice for the public chat.

Do not build these yet, and do not design them out:

- One function reads the bank for a chat answer. The public chat calls it
  today, and another caller can use it later.
- A fact records where it came from. Today that is always the owner. A source
  can be a second value later.
- A job belongs to a company. Outreach can add a contact to that company
  later.

- Add no speculative code: no empty tables, no flags for features that do not
  exist, and no placeholder branches. See
  [delete what is off the common path](../principles/delete-off-the-common-path.md).

## Hard invariants

A change that breaks one of these breaks the business. The [owner](#owner)
decides what each one says. A journey proves that each change keeps it. See
[proof gates code](../principles/proof-gates-code.md), which also lists the
core journeys that every product has.

1. **There is one copy of the information.** The public page and the studio
   read the same profile and the same bank. A change in the studio shows on the
   public page with no publish step.
2. **Nothing private reaches the public page.** A role, a project or a fact
   marked "Private" never appears in a public response. Neither does a job, a
   fit rating, a job-specific resume or a Home chat message. The general
   resume may show only what the current public bank and profile support.
3. **Only the owner changes the information.** A request from the public page
   never writes. A request to the studio is refused without a valid Cloudflare
   Access identity for the owner.
4. **Nothing invents a number, a title, a date or an employer.** Each number in
   a resume or in a fit rating stands in a fact that the line names. A line may
   reword its facts, and it states nothing past what they hold. See
   [0013](./decisions/0013-raise-the-job-search-baseline.md).

## End-to-end journeys

Each hard invariant has one journey that proves it. The `journey` field of
each invariant in the [primitives registry](./architecture/primitives.yaml)
names it. See [test the workflow](../principles/test-the-workflow.md).

1. The owner edits the pitch in the studio. A visitor then loads the public
   page and sees the new pitch.
2. The owner marks a fact "Private". A visitor asks the public chat about it,
   and the answer does not contain it.
3. A request with no Cloudflare Access identity calls a studio command. The
   server refuses it, and the bank does not change.
4. The owner saves a job. Each number in its resume appears in a fact that the
   line names.

## What not to assume

- **"The public page has its own data."** It does not. It reads the same
  profile and bank as the studio, without what is marked "Private".
- **"Users sign up."** Nobody signs up. The product has one owner, and
  Cloudflare Access is the gate. The app has no sign-in screen.
- **"A record belongs to a tenant."** The product has no tenants. Every record
  belongs to the one owner.
- **"A resume is a file the owner uploads."** The studio writes each resume
  from the bank, either for a job or as the public general resume.
- **"The repository can hold sample career data."** It cannot. This repository
  is public. Tests and fixtures use invented people and companies.

- **This is not a prototype.** This app is the one that ships, and `main` is
  production. The conclusion of a spike goes into a
  [decision record](./decisions/index.md). The code of the spike does not stay
  in the repository.

## Agent guidance

- Read this file before you add a screen, field, role or flow.
- Name the user. Each feature serves a goal from this page, and its issue names
  it. If you cannot name one, ask the [owner](#owner) before you build.
- Check each change against the hard invariants. Prove a change that touches
  one with its journey. Ask the owner only to change what an invariant says.
- Use the present tense only for behavior that exists in the repository. Keep
  roadmap items in "Later, not now".
