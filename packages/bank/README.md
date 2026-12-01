# Bank

The knowledge bank: roles, projects and facts, edited in the studio and read by the public page.

- `contract/bank.ts` declares the three records, the ten commands and the public route.
- `contract/checks.ts` holds the checks of a date, which the studio and the server both run.
- `contract/tree.ts` builds the tree of roles, projects and facts in their order.
- `contract/public.ts` holds `publicBankOf`, the one function that decides what a visitor may get.
- `contract/catalog.ts` lists the known technologies, and `contract/technologies.ts` matches them in the text of a project and checks the names a model gives.
- `contract/technology-rollup.ts` holds `technologiesOf` and `publicTechnologiesOf`, the roll-up of the confirmed technologies that the studio, the fit rating and the public chat read.
- `jobs/find-technologies.ts` finds the technologies of a project after a change to its words, and writes them as suggestions.
- `commands/bank.ts` holds every local change, so the first screen loads one module for them.
- `service/bank-records.ts` gives the whole bank to the server code of another package, such as the fit rating.
- `contract/tree.ts` also gives `bankVersionOf`, the mark that tells a fit rating that the bank changed.
- `runtime/routes.server.ts` answers `GET /public/bank` with the public bank only.

See [the owner keeps the knowledge bank](../../docs/contributing/architecture/owner-keeps-the-bank.md).

This package has these sections: `contract/`, `commands/`, `repo/`, `service/`, `jobs/`, `runtime/`, `ui/`, `testing/`. See
[package sections](../../docs/contributing/architecture/index.md) for what each
one holds and who may import it.
