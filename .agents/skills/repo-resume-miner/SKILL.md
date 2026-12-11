---
name: repo-resume-miner
description: Evidence-first per-project codebase mining for the Eggers.dev knowledge bank and interview preparation. Inspects a local repository read-only, indexes code/config/migration/test/CI signals via tools/repo-evidence.ts, classifies claims by evidence tier and technical depth (L1-L4), runs an anti-inflation review, and emits grounded bank-import v1 blocks ready for Studio import.
---

# Repo Resume Miner

Turn a local code repository into accurate, code-backed project entries for the Eggers.dev knowledge bank (`bank-import` v1) and interview prep. Treat verified code as the hard boundary: implemented capabilities can enter the bank, carefully inferred engineering properties require restrained phrasing, and unimplemented ideas stay out of the bank as future work.

> **Eggers.dev Hard Invariant 4 & Zero Telemetry:** Every number, technology, capability, qualifier, and outcome must trace to files you actually read in the repository or facts the owner confirmed. Never invent metrics, traffic, latency, or ownership. Run strictly read-only and offline with `tools/repo-evidence.ts` — zero telemetry, zero network calls, and never read `.env` or secret files. Provenance: adapted from [ZhangJYe/repo-resume-miner](https://github.com/ZhangJYe/repo-resume-miner) (MIT — see [LICENSE](./LICENSE)).

## Workflow

1. **Index the repository read-only.** Run the local, offline Eggers.dev scanner from this repository against the target project directory:

   ```bash
   mise exec -- bun tools/repo-evidence.ts --root /path/to/project --pretty
   ```

   Pass `--author "you@example.com"` (repeatable) when mining a multi-author repository so the index also returns committer date ranges, surviving created files, module reuse counts, and squash/rebase-safe shipped-commit verification. Treat the JSON output as a navigation index, **never** as final truth.

2. **Inspect the matched source files directly.** Read manifests (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`), entrypoints, core domain modules, schemas/migrations, tests, and CI/deploy configs. Evidence in code beats claims in a `README.md` (a README saying "RAG" or "distributed" does not count unless code proves it).

3. **Build a code evidence table.** For every candidate highlight, record:
   - exact file path and line range or symbol/config name,
   - what the code proves,
   - evidence level (`implemented`, `inferred`, or `extensible`),
   - technical depth (`L1`–`L4`).

   Read [evidence-taxonomy.md](./references/evidence-taxonomy.md) for the classification rules and depth rubric.

4. **Run the anti-inflation review.** Check every candidate fact against [anti-inflation.md](./references/anti-inflation.md): name the exact proof, the interviewer's first verification question, the weakest third-level follow-up, and safer wording if any word overreaches. Drop or downgrade anything that fails.

5. **Separate verified facts from owner questions.**
   - Facts fully proved by code/tests/configs go into `tier: "bank"`.
   - Facts that need real-world context code cannot prove (user counts, business outcome, team size, partner teams, whether the owner led vs. contributed, or exact end dates) go into `tier: "bank+question"` with a concise `question` for the owner — never guessed.

6. **Emit the deliverable and `bank-import` block.** Follow [bank-import-output.md](./references/bank-import-output.md) to output:
   - a concise **Project Fact Summary** (stack, architecture map, L2–L4 highlights with file citations),
   - **Anti-Inflation & Interview Follow-Up Notes** (call chain, trade-offs, third-level follow-up questions),
   - a valid ` ```bank-import ` JSON block (`version: 1`) respecting Eggers.dev's `bankLimits`, ready to paste into `/studio/bank/import` or dry-run with `tools/bank-import.ts`.

## Required Evidence Rules

- **Cite files and symbols in analysis notes** (`path/to/file.ts:42` or symbol name), while keeping raw internal file paths, secrets, and ticket keys out of resume-facing `bank-import` prose unless the project itself is public/open-source.
- **Evidence beats labels.** Verify every technology in actual imports/configs/manifests before listing it in `projects[].technologies`.
- **Never invent quantitative impact.** Without a checked-in benchmark, test assertion, schema count, or owner-confirmed metric, describe the concrete engineering mechanism instead of inventing percentages or latency numbers.
- **Match ownership to evidence.** Use "contributed to", "implemented", or "added" unless git history or the owner confirms end-to-end ownership ("architected", "led", "owned").
- **Keep L1 trivia out of headline facts.** Basic CRUD, formatting sweeps, minor dependency bumps, and single-line config tweaks are context, not project highlights.

## References

- [evidence-taxonomy.md](./references/evidence-taxonomy.md) — `implemented` / `inferred` / `extensible` classification, L1–L4 depth rubric, and search patterns.
- [anti-inflation.md](./references/anti-inflation.md) — 5-question verification check, forbidden → grounded wording table, and third-level interview follow-ups.
- [bank-import-output.md](./references/bank-import-output.md) — `bank-import` v1 JSON contract, field limits, `tier: "bank"` vs `tier: "bank+question"`, and Studio/CLI import commands.
