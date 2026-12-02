# Bank

The knowledge bank: roles, projects and facts, with the owner's schools and certifications, edited in the studio and read by the public page.

- `contract/bank.ts` declares the roles, projects, facts and technologies, their commands, the public route and `bankContract`, which lists every record, command and job of the package.
- `contract/limits.ts` holds the longest value of each text, and the month and year kinds.
- `contract/credentials.ts` declares the schools and certifications, with their commands.
- `contract/suggestions.ts` declares the writing coach's suggestions, their commands and their job.
- `contract/technology-commands.ts` declares the commands and the job of the technologies.
- `contract/checks.ts` holds the checks of a date, a year, a website and a link, which the studio and the server both run.
- `contract/coach.ts` holds the writing coach's plain checks of a role, a project and its facts.
- `contract/grounding.ts` holds `isGrounded`, the check that a rewording says nothing past its sources.
- `jobs/suggest-wording.ts` asks the model for stronger wording of one text, and keeps it only when `isGrounded` holds it.
- `contract/import.ts` reads a bank-import block that an agent mined, and `contract/import-items.ts` checks each of its items with the bank's own rules. `contract/import-plan.ts` builds the preview and its ticks, `contract/import-steps.ts` lists the bank's commands for the ticked items, in the order of the block, and `contract/import-run.ts` runs them, retries what is missing, and says what became of each.
- `contract/tree.ts` builds the tree of roles, projects and facts in their order.
- `contract/public.ts` holds `publicBankOf`, the one function that decides what a visitor may get.
- `contract/catalog.ts` lists the known technologies, and `contract/technologies.ts` matches them in the text of a project and checks the names a model gives.
- `contract/technology-rollup.ts` holds `technologiesOf` and `publicTechnologiesOf`, the roll-up of the confirmed technologies that the studio, the fit rating and the public chat read.
- `jobs/find-technologies.ts` finds the technologies of a project after a change to its words, and writes them as suggestions.
- `commands/bank.ts` holds every local change, so the first screen loads one module for them.
- `service/bank-records.ts` gives the whole bank to the server code of another package, such as the fit rating.
- `contract/tree.ts` also gives `bankVersionOf`, the mark that tells a fit rating that the bank changed.
- `runtime/routes.server.ts` answers `GET /public/bank` with the public bank only.

See [the owner keeps the knowledge bank](../../docs/contributing/architecture/owner-keeps-the-bank.md), [the owner imports mined work](../../docs/contributing/architecture/owner-imports-work.md) and [the writing coach](../../docs/contributing/architecture/writing-coach.md).

This package has these sections: `contract/`, `commands/`, `repo/`, `service/`, `jobs/`, `runtime/`, `ui/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
