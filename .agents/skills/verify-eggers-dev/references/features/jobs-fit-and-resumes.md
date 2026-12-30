# Jobs, Fit, and Resumes

## Surface and entry points

- **Job discovery & paginated queries:** `packages/jobs/` and `features/studio/` power watched company boards (`Greenhouse`, `Lever`, `Ashby`, `Workday`), `HN` and `X` discovery, careers-page apply guides, two-sided preferences, and cursor-paginated `/studio/query/*` FTS5 endpoints.
- **Fit rating, resumes & exports:** `packages/jobs/jobs/rate-job.ts` and `packages/jobs/jobs/write-resume.ts` generate grounded two-sided fit checks, tailored and general resumes, immutable snapshots, LinkedIn copy, interview prep, and `PDF` / `DOCX` downloads.

## Invariants and contracts

- **`nothing-invented` (`docs/contributing/architecture/primitives.yaml`):** `checkedFit` (`packages/jobs/service/fit.ts`) drops any strength or found qualification lacking valid bank fact citations or containing numbers/technologies absent from cited facts; `ResumeJudge` (`packages/jobs/service/resume-judge.ts`) checks every reworded bullet and summary clause-by-clause and falls back to verbatim bank facts on refusal.
- **Dual-branch model proof:** `features/studio/journeys/nothing-invented.pw.ts` proves **both** clean UI refusal when `MODEL_PROVIDER=off` **and** grounded fit rating, adversarial invented-number stripping (`99%` / `50` services), resume generation, and `Resume-Fernwick-Maps.pdf` (`unpdf` reading-order check) + `.docx` export against a deterministic local OpenAI-compatible upstream.
- **Scale & prompt-injection guards:** Heavy job models never enter eager `org:*` `/sync` snapshots (`apps/api/src/eager-groups.test.ts`), and listings with `promptAlerts` never auto-queue resume generation.

## Executable proof

```sh
mise exec -- bun test packages/jobs apps/api/src/eager-groups.test.ts
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey nothing-invented
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey general-resume
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey companies-table
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey large-dataset-scale
```

## Failure modes and negative controls

- Modifying SQL/FTS filters in `packages/jobs/repo/` without adding boundary tests trips `H-TEST-01` in `tools/check-seam-protocol.ts`.
- Negative control: `packages/journeys/testing/grounded-openai-mock.ts` injects an ungrounded `99 percent across 50 microservices` strength into the OpenAI-compatible response, and `nothing-invented.pw.ts` asserts `checkedFit` strips it before rendering.
