# Eggers.dev Verification Feature Maps

Select the feature map matching every changed subsystem, execute its targeted unit and 3-device Playwright journey proofs, and finish with `mise exec -- bun run validate`.

| Feature Map | Owned Paths | Primary Proof Journeys & Suites |
| --- | --- | --- |
| [Public Profile and Writing](./public-profile-and-writing.md) | `apps/web/`, `features/public-page/`, `packages/profile/`, `packages/writing/` | `one-copy`, `public-page-live`, `public-page-open`, `writing-publish`, `apps/web/lib/worker-handler.test.ts` |
| [Grounded Q&A and Laya](./grounded-qa-and-laya.md) | `packages/chat/`, `packages/model/`, `apps/api/laya/`, `apps/api/src/spend-ledger.ts` | `public-chat`, `public-reads-pass-access`, `packages/model/runtime/model.server.test.ts` |
| [Studio Evidence Bank and Privacy](./studio-evidence-bank-and-privacy.md) | `packages/bank/`, `packages/references/`, `packages/access/`, `packages/sync/` | `private-stays-private`, `bank-on-server`, `bank-import`, `apps/api/src/retained-state-space-upgrade.test.ts` |
| [Jobs, Fit, and Resumes](./jobs-fit-and-resumes.md) | `packages/jobs/`, `features/studio/` | `nothing-invented`, `jobs-by-hand`, `jobs-quality-filters`, `companies-table`, `company-directory`, `large-dataset-scale`, `general-resume`, `linkedin` |
| [Studio MCP and Access Boundary](./studio-mcp-boundary.md) | `apps/api/src/mcp/`, `apps/api/src/access.ts`, `packages/identity/`, `tools/mcp-bridge.ts`, `tools/cloudflare-deploy.ts` | `stranger-reaches-the-studio`, `apps/api/src/mcp/readonly.test.ts`, `apps/api/src/mcp-auth.test.ts`, `tools/mcp-bridge.test.ts`, `tools/cloudflare-deploy.test.ts` |
