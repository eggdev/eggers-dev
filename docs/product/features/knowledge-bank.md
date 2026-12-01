# Knowledge bank

## What it is

The knowledge bank is the owner's work, kept as a tree with three levels: role, then project,
then fact. The studio and the public page both use it.

A role is a time of work at one employer, with the employer's website, such as `nba.com`, when
the owner adds it. A project is a named piece of work, told in four parts
called CARL: Context, Action, Result, Learning. A fact is one true sentence about the work, and
it can hold a number.

Each project has technologies, such as Next.js or PostgreSQL. The owner types one, or the studio
finds one in the project's own words and suggests it. A suggestion counts only once the owner
confirms it. A project can be marked "Actively working on", mostly for a personal project.

The bank is what makes this product different. Other products keep one resume, or one long text
about the person. Separate facts can be pointed to, corrected and used again.

## What goes in

- What the owner tells the Home chat about their work.
- What the owner adds or corrects by hand, such as the website of a role's employer.
- The "Private" mark, which the owner puts on a role, a project or a fact.
- The technologies the owner types on a project, and the suggestions the owner confirms or
  dismisses.
- The switch "Actively working on" of a project.

## What comes out

- A tree that the owner can read, search and edit.
- The facts that a fit rating and a resume point to.
- What the public chat answers from: everything that is not marked "Private", with the website
  of each public role's employer.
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
