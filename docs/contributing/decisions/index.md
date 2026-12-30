# Decision records

A steering list of product-shaped decisions that are already made. Most are a no
with a revisit-if. Read the steering list before you propose a new primitive,
surface or storage home. [Architecture](../architecture/index.md) and code
describe how the system works.

## Keep a record short

Agents load these records often. A record has three parts: context, decision,
consequences. It has at most 500 words. A record that needs more is usually two
decisions, or an architecture page.

## When to add a record

Write a record for a departure from the baseline, or for a no.

Write one after you decide not to build something that the next agent would
otherwise propose again. Also write one before you go through a
[one-way door](../../principles/two-way-doors.md), such as a stored shape change.

1. Copy [`0000-template.md`](./0000-template.md) to the next unused number, with
   a kebab-case slug. Check this index on `main` first.
2. Add the record to the steering list below with a one-line summary of the no.

Do not write a record for each PR, for a layout or UI change, or for a library
pick that the code already shows.

The `check-decisions` target rejects:

- A duplicate number, or a file name that is not `NNNN-kebab-slug.md`
- A status other than the three above, or a status link to a record that does
  not exist or is not later
- A record with no `**Revisit if:**` line
- A record over 500 words
- A record that this index does not list once, or lists in the wrong section

## Changing a decision

Do not edit or delete an accepted record. Write a new record, then change only
the status line of the old one:

| The new record               | Old status                             | Old record in the index |
| ---------------------------- | -------------------------------------- | ----------------------- |
| Replaces the whole decision  | `superseded by [NNNN](./NNNN-slug.md)` | Historical              |
| Changes part of the decision | `amended by [NNNN](./NNNN-slug.md)`    | Steering list           |

A record amended more than once lists each amending record:
`amended by [0007](./0007-a.md), [0012](./0012-b.md)`.

## Steering list

- [0004](./0004-no-design-canvas-tool-for-proposals.md): no design canvas tool, such as Pencil or Paper. Design proposals render in the app, on the real design system.
- [0008](./0008-render-the-public-page-on-each-request.md): no build-time render and no shared cache for the public page. The server renders it for each request, so a profile edit shows on the next load.
- [0009](./0009-durable-object-sqlite.md): no database server and one `Space` Durable Object holding every SQLite table, the sync socket and the alarm (amended by 0015 for the `Laya` inference container).
- [0011](./0011-fork-from-clutch-with-a-minimal-process.md): no Clutch sync and no process machinery past the minimum: GitHub Issues, `validate`, four CI checks, owner-approved merges and decision records (amended by 0018 to protect `main` with a GitHub ruleset).
- [0012](./0012-no-notes-package-and-no-mcp-endpoint.md): no notes example package and no MCP endpoint. Old notes rows and events stay in the space, and the event log never sends a model that no contract declares.
- [0013](./0013-raise-the-job-search-baseline.md): the job-search baseline rises: a resume line may reword its facts and is checked against them, the owner's writing may get suggestions, and discovery grows past the watched companies.
- [0014](./0014-deepseek-on-workers-ai.md): no model key by default. DeepSeek V4.1 Flash answers through the Worker's `AI` binding, and the Claude API is a second provider that `MODEL_PROVIDER` picks.
- [0015](./0015-laya-container-triage.md): self-hosted offline `Laya` Cloudflare Container (`multilingual` mmBERT-base) gates external job scraping with `jobs_screened` and quick fits, escalating only `'Apply'` or `Saved` jobs to DeepSeek V4.1 Flash.
- [0016](./0016-effect-ui-and-scalable-sync-rebuild.md): no React, One, Expo, Drizzle, `idb`, or `op-sqlite`. Effect UI (`apps/web`), pure `effect/sql`, paginated `/studio/query/*` routes with `StudioPulse` invalidation, and shift-left Clutch verification replace the legacy stack while keeping all 28 tables and Wrangler DO identity intact.
- [0017](./0017-design-context-and-craft-architecture.md): adopts Clutch `v2.58.1`'s design genome, spatial archetypes, taste ledger, feel specimens, spring tokens, `filmstrip.ts` optical audits, `presentation.ts` domain contracts, and blocking `check-design-context` validation without changing `contract.json`.
- [0018](./0018-protect-main-with-github-ruleset.md): `main` is protected by an active GitHub Repository Ruleset requiring pull requests, linear squash history, no force-push or deletion, and green `validate`, `commits`, `secrets`, and `journeys` checks.

## Historical

- [0001](./0001-allow-shrink-only-ratchets.md): a repository could keep a shrink-only ratchet baseline. Record 0011 supersedes it, and the ratchets are gone.
- [0002](./0002-merge-most-prs-with-no-human.md): most PRs merged with no human. Record 0011 supersedes it, and the owner approves each merge.
- [0005](./0005-the-owner-signs-off-what-cannot-be-paid-back.md): the owner signed off what could not be paid back, and other changes merged on proof. Record 0011 supersedes it.
- [0006](./0006-no-cap-on-the-blocking-checks.md): no cap on the blocking checks and no not-doing list. Record 0011 supersedes it.
- [0003](./0003-a-pure-clutch-sync-takes-owner-findings-as-approved-upstream.md): a pure Clutch sync's owner findings held no PR. Record 0005 supersedes it, and no model finding holds a merge.
- [0007](./0007-one-platform-runs-the-code.md): Cloudflare ran the code, with the API in a Container, and Neon was only Postgres. Record 0009 supersedes it, and the data lives in a Durable Object.
- [0010](./0010-workers-ai-default-model.md): Workers AI answered with Llama 4 Scout. Record 0014 supersedes it, and DeepSeek V4.1 Flash answers.
