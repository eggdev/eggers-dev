# Knowledge bank

## What it is

The knowledge bank is the owner's work, kept as a tree with three levels: role, then project,
then fact. Beside the tree, it keeps the owner's schools and certifications. The studio and the
public page both use it.

A role is a time of work at one employer, with the employer's website, such as `nba.com`, when
the owner adds it. A role also holds what a recruiter's parser reads: an industry-standard title
beside the employer's own, such as "Senior Software Engineer" for "Member of Technical Staff",
the place of the work, such as "Berlin, Germany" or "Remote", and the employer's legal name for a
resume, such as "Acme, Inc.". A side project is a role of the owner's own, apart from any employer,
such as a personal app with several projects of its own. It has a name, the owner's part, such as
"Creator", its whole public link, such as the page of an app in a store, and its months. The bank lists side projects in their own group, the
public chat tells them apart from the work history, a resume lists them under Projects, and a fit
rating counts no level or years from them. A project is a named piece of work, told in four parts
called CARL: Context, Action, Result, Learning. A project has a scope in three short lines: the
team size, the partner teams, and the users or scale it reached. A project keeps no dates. A fact
is one true sentence about the work, and it can hold a number.

A school holds the fields that an applicant tracking system keeps: the school, the degree, the
field of study, the start and end month and year, and optional honors. A certification holds its
name, its issuer, the year earned, an optional expiry and an optional link.

Each project has technologies, such as Next.js or PostgreSQL. The owner types one, or the studio
finds one in the project's own words and suggests it. A suggestion counts only once the owner
confirms it. A project can be marked "Actively working on", mostly for a personal project.

The bank is what makes this product different. Other products keep one resume, or one long text
about the person. Separate facts can be pointed to, corrected and used again.

## What goes in

- What the owner tells the Home chat about their work.
- A bank-import block: what an agent found when it mined an old repository. The owner pastes
  it, ticks what goes in, and the studio adds it word for word. See [Import](#import).
- What the owner adds or corrects by hand, such as the website of a role's employer.
- The "Private" mark, which the owner puts on a role, a project, a fact, a school or a
  certification.
- The owner's schools and certifications.
- A suggestion of stronger wording that the owner accepts, as is or after an edit.
- The technologies the owner types on a project, and the suggestions the owner confirms or
  dismisses.
- The switch "Actively working on" of a project.
- The agent stats: a daily measure of how much the owner uses AI coding agents, from GitHub
  attribution and T3 Code. They keep a project "Agent-driven development" with facts such as
  "Using Claude Code since August 2025". The owner can mark one "Private" or delete it, and the
  refresh respects that; the numbers are not edited by hand. See
  [the agent stats](../../contributing/architecture/agent-stats.md).

## What comes out

- A tree that the owner can read, search and edit.
- The facts that a fit rating and a resume point to.
- What the public chat answers from: everything that is not marked "Private", with the website,
  the standard title and the location of each public role, the scope of each public project, and
  each public school and certification.
- The writing coach: a short list on each role and project of what a recruiter looks for and does
  not find, each with a plain fix.
- The Learning of each project, which is the insight the owner shares.
- The confirmed technologies of each project, rolled up across the bank. The roll-up says how
  many projects use each one, which projects are the latest, and under which roles. A fit rating and the public
  chat read the same roll-up, and the public chat counts only public projects.

## Technologies

- **Found, never invented.** The studio finds a technology only where the project's text or its
  facts name it. It finds the name or a known alias, such as "Postgres" for PostgreSQL. A short word
  that is also plain English, such as "go", needs its case and a context, such as "in Go". Each
  suggestion keeps the passage that names it.
- **The owner decides.** A suggestion counts for nothing until the owner confirms it. A dismissed
  suggestion is remembered, and the studio never suggests it again. A removed technology is
  remembered the same way.
- **The latest projects.** The projects marked "Actively working on" come first. Then each project
  by the dates of its role: a role held now, then the one that ended last, then the one that
  started last. A project of no employer that is not active comes last. Projects have no date of
  their own.

## Writing coach

- **Plain checks first.** A role with no industry-standard title, a Result with no number, an
  Action that says "we" and never "I", a vague verb such as "helped" or "worked on", a Learning
  that does not say what changed for the owner, and a project with no scope each get one line,
  with a fix in the terms of large employers' hiring pages: "accomplished X, as measured by Y, by
  doing Z". The list follows the owner's words as they type. It needs no model.
- **Stronger wording, from the project only.** "Suggest stronger wording" under a part or a fact
  asks the studio's model for a rewording. It may change the order and the words. It may not add
  a number, a title, a date, an employer, a technology or a claim that the project's own text and
  facts do not hold. The studio checks each suggestion, and one that adds anything is never shown.
  The screen says why instead.
- **The owner decides.** A suggestion changes nothing until the owner accepts it. The owner can
  edit it first, or dismiss it. The accepted text is the owner's own writing from then on. A
  suggestion goes stale once the owner changes the text it was for.

## Import

- **Mined, then checked by the owner.** An agent reads an old repository and writes a
  "bank-import" block: a role, its projects with their facts and technologies, and any schools
  and certifications. The owner pastes the block on the bank, or on one role to add projects
  there.
- **A preview with a tick for each item.** Each item shows as the bank will store it. A fact that
  the agent was not sure of arrives unticked, with its question. The writing coach's checks show
  as hints and block nothing.
- **The bank's own rules.** An item that breaks a rule of the bank, such as a month that is not a
  month, shows the problem and cannot go in. A role that the agent could not date, with an end of
  "confirm", must get its month first, and its projects wait for it. The owner fixes the pasted
  text and checks again.
- **Nothing twice.** A role with the same employer and start as one in the bank takes the new
  projects, and stays as it is. A project with a name the role holds already arrives unticked.
- **Word for word.** Add writes each ticked item exactly as the block says, with no model. The
  role opens with a count of what went in, and the owner edits any line from there.

The block format is in
[the owner imports mined work](../../contributing/architecture/owner-imports-work.md).
