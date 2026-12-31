# Studio Evidence Bank and Privacy

## Surface and entry points

- **Knowledge bank & mining:** `packages/bank/` manages roles (`/studio/bank/role/:id`), CARL projects (`/studio/bank/:id`), tiered facts, suggested/confirmed technologies, education and certifications (`/studio/bank/credentials`), writing-coach suggestions, idempotent `bank-import` v1 blocks (`/studio/bank/import`), GitHub repository mining (`/studio/bank-mine`), and T3 agentic tool usage (`/studio/agent-stats`) under `/studio/bank`.
- **References & sync storage:** `packages/references/` manages work references and visitor introduction requests; `packages/sync/` and `apps/api/src/space.ts` persist all tables inside the `Space` SQLite Durable Object.
- **Verifiable DOM selectors:** `aria-label="Facts"`, `aria-label="Technologies"`, `aria-label="Suggested technologies"`, `aria-label="Matching technologies"`, `aria-label="Writing coach"`, `aria-label="Loading knowledge bank"`.

## Invariants and contracts

- **`private-stays-private` (`docs/contributing/architecture/primitives.yaml`):** Toggling `private: true` on a role cascades privacy to every child project, fact, technology, and suggestion in public reads (`/public/bank`, `/llms.txt`, `/resume.pdf`), while reference emails in `packages/references/` never leave the server on `/public/references`.
- **Retained-state additive migrations:** Upgrading an earlier `Space` SQLite database (`apps/api/src/migration-compat.test.ts`, `apps/api/src/retained-state-space-upgrade.test.ts`) preserves 100% of existing rows, keeps private records absent from all `/public/*` routes, and leaves subsequent Studio writes functional.
- **Confirmed-only technologies:** Newly detected technologies start as `suggested` and never appear publicly or feed fit/resume matching until confirmed by the owner.

## Executable proof

```sh
mise exec -- bun test packages/bank packages/references apps/api/src/migration-compat.test.ts apps/api/src/retained-state-space-upgrade.test.ts apps/api/src/bank-import.test.ts
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey private-stays-private
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey bank-on-server
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey bank-import
```

## Failure modes and negative controls

- Destructive SQL (`DROP TABLE`, `DROP COLUMN`, non-idempotent table rebuilds) is forbidden on `Space` SQLite; `check-migrations` and `check-db` enforce additive migration safety.
- Negative control: mark a fact or parent role private via Studio UI (`features/studio/journeys/private-stays-private.journey.ts`) or MCP (`apps/api/src/mcp.test.ts`) and assert its text disappears immediately from `/public/bank` and `/` SSR HTML.
