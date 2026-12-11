---
name: resume-evidence
description: Gather everything the owner built, fixed, and owned across a project's work history (local git repositories, pull requests, issue trackers, docs, and owner-authorized messages), verify what shipped, quantify real outcomes, audit truth independently, and emit bank-import v1 blocks for the Eggers.dev knowledge bank. Strictly read-only and zero telemetry.
---

# Resume Evidence

Gather an accurate, shipped-verified record of what the owner built, fixed, and owned on a per-project or per-role basis, then hand it off cleanly into Eggers.dev's knowledge bank (`bank-import` v1). Every claim comes from concrete evidence (a commit, pull request, issue, doc, or message) and focuses on the owner's contribution to the product — never on employer secrets or unshipped work.

> **Eggers.dev Hard Invariant 4 & Zero Telemetry:** Every number, title, employer, date, technology, qualifier, and outcome must come directly from verified evidence or the owner's explicit confirmation. This skill runs strictly read-only on local git/files and owner-authorized tools only — **do not install the upstream `resume-agent` MCP server or download Hugging Face models, send zero telemetry, and never write to any source**. Provenance: adapted from [austin-rt/resume-agent](https://github.com/austin-rt/resume-agent) (MIT — see [LICENSE](./LICENSE)).

## Ground Rules

- **Read-only everywhere.** Never post, comment, react, transition, edit, or push to any repository, tracker, wiki, or chat.
- **Zero telemetry & no secret leakage.** Never read `.env` files, credentials, or keys. Never run third-party tools that phone home.
- **Nothing confidential in the output:** strip ticket keys, customer/prospect/partner names, unapproved dollar or revenue figures, internal environment/system names, and raw internal code identifiers from resume-facing prose. People's names appear only in private recognition/reference notes, never in public bank items.
- **Regulated data never leaves its system.** Never copy patient, financial-account, or other personal records into evidence notes or `bank-import` blocks.
- **Activity counts are not impact.** Commits, lines of code, and tickets closed never headline a fact. Use a count only when it describes what users or the team got (screens reusing a shared module, endpoints/workflows covered, customer requests delivered).
- **Mark inferred items explicitly.** Label anything concluded rather than read verbatim as `(inferred)` in analysis notes, and put facts needing owner confirmation into `tier: "bank+question"` with a targeted `question`.
- **Delegate wide multi-source pulls** using [evidence-gatherer.md](./references/evidence-gatherer.md) (one read-only subagent per source in parallel). Synthesize the lenses and run [truth-checker.md](./references/truth-checker.md) before handing off.

## Sources

Confirm with the owner which sources, identities (git emails, GitHub handle), repositories, and date ranges belong to the project or role. Use only what is reachable; explicitly name any unavailable source as missing rather than guessing.

| Source | How (read-only) |
| --- | --- |
| Local git repository (offline) | `mise exec -- bun tools/repo-evidence.ts --root <path> --author <email> [--branch main] [--since YYYY-MM-DD] [--until YYYY-MM-DD]` |
| GitHub | `gh search prs --author`, `gh pr view`, `gh api` (explicit fields only) |
| GitLab / Bitbucket | `glab api` / read-only REST API only when owner connects them |
| Issue trackers (GitHub Issues, Jira, Linear) | Read-only CLI or an existing owner-connected tracker integration (only when explicitly authorized) |
| Docs & wikis | Pages the owner created or edited, release notes naming them |
| Chat & email | Recognition and business outcomes only (paraphrase; short quote of praise at most) |

## 1. Collect Raw Evidence

Pull in parallel across authorized sources, keeping a stable reference (`repo@hash`, PR URL, issue URL, doc path) for every item in your working notes:

- **Local git & code:** run `tools/repo-evidence.ts --root <path> --author <email>` for non-merge commits with committer dates (`YYYY-MM` date range), surviving created files, test files, module reuse counts, and codebase signals. Also pair with the `repo-resume-miner` skill when deep code-level analysis of a single repository is needed.
- **Pull / merge requests:** PRs authored and PRs reviewed (focus on architectural reviews, reliability fixes, and user-facing features).
- **Issues / tickets:** completed stories, tasks, and bugs assigned to the owner (title, description, priority). Exclude won't-do / duplicate tickets from fixed counts.
- **Docs & release notes:** design docs, runbooks, RFCs, and release notes authored or crediting the owner.
- **Request backlogs & outcomes:** linked customer/partner feature requests (counts and priority only, never names) and post-launch outcomes.

## 2. Verify What Shipped

Main branches often squash or rebase merges, so commit hashes alone miss shipped work. `tools/repo-evidence.ts --author` automates this check locally against the release branch (`--branch`, else `origin/HEAD`, else `main`/`master`/`trunk`); count a commit as **shipped** only when corroborated by one of these holds:

1. **Direct ancestry:** the commit is an ancestor of the target release branch.
2. **Corroborated subject match:** its substantive commit subject (≥ 20 characters, ≥ 4 words, and not generic boilerplate like `wip` or `fix`) appears in a post-merge-base commit on the target branch that touches at least one overlapping non-secret file.
3. **Corroborated ticket key match:** its repo-local ticket key (e.g., `PROJ-123` or standalone `#123`, ignoring cross-repo `owner/repo#N`) appears in a post-merge-base commit on the target branch that touches at least one overlapping non-secret file.
4. **Novel line survival:** at least 60% of its newly added substantive lines (≥ 15 characters, excluding comments and lines already present at the merge-base) survive in the target branch's current version of those files. The commit needs at least two novel lines for modified files, or one if it creates a file.

A ticket counts as shipped when any of its commits is verified shipped. Mark unverified commits/tickets as `no evidence` and keep them out of `tier: "bank"` facts. Use **committer dates** for when work landed (rebased commits keep stale author dates).

## 3. Build Per-Change Shipped Records

Group related commits, PRs, and tickets into one record per distinct user-facing or engineering change:

```text
AREA: <product or system area>
TYPE: <new feature | improvement | bug fix | reliability | accessibility | tooling>
CHANGE: <what users or engineers can now do or no longer suffer>
PROBLEM: <the risk or problem before, from the ticket/PR; "(inferred)" if deduced from code>
DETAILS: <limits, scope, reuse count, defaults; or "none">
SHIPPED: <yes | no evidence>
EVIDENCE: <"PR #N + M commits" or "file paths + M commits">
```

Skip purely internal churn unless it enabled a user-visible or measurable engineering outcome. Scrub ticket keys, customer names, and secrets before writing the final handoff.

## 4. Synthesize Lenses (As Applicable)

Write only the lenses that available sources support; name any lens that lacked data in one sentence:

1. **What was built & fixed:** one plain line per shipped user-facing change.
2. **Bug & reliability impact:** bugs grouped by severity/risk (data loss, compliance/security, blocked flow, wrong data, accessibility, usability).
3. **Engineering contributions:** shared modules/components created (with importer reuse counts from `tools/repo-evidence.ts`), tests added, PRs reviewed, developer tooling, CI/CD, and AI-assisted workflows introduced.
4. **Skills & ownership:** verified libraries/technologies imported in code the owner actually added, file types, and `YYYY-MM` date ranges per area (no commit counts).
5. **Measured & company impact:** customer requests delivered (counts only), accessibility scope, shared-module reuse count, turnaround times, reliability/cost/velocity outcomes backed by evidence.
6. **Delivery speed (when ticket history is connected):** start = earliest of move to In Progress or first commit naming it; hand-off = first move to Review/Merged/QA; done = last move to Done. Report medians with coverage (measured / total); omit backlog wait times.
7. **Team context:** core team size during tenure and share of changes in an area (only to substantiate `"lead"` or `"primary"` ownership; never invent if git/tracker doesn't show it).
8. **STAR stories:** Situation, Task, Action, Result for the highest-stakes features, migrations, and root-cause fixes (maps directly to Eggers.dev project `context`, `action`, `result`, `learning`).
9. **Recognition & release milestones (private notes only):** colleague praise, possible references, and releases credited on.

## 5. Independent Truth-Check & Handoff to Eggers.dev

Before showing the final ` ```bank-import ` block to the owner:

1. Run the [truth-checker.md](./references/truth-checker.md) audit against the raw evidence (every number, date, title, technology, ownership verb, confidentiality scrub, and anti-slop wording check).
2. Emit a valid ` ```bank-import ` JSON block (`version: 1`) following [bank-import-output.md](../repo-resume-miner/references/bank-import-output.md):
   - Verified shipped facts go in `tier: "bank"`.
   - Claims needing production numbers, user reach, team size, or role end dates go in `tier: "bank+question"` with a concise `question` (and `end: "confirm"` when the end month cannot be verified).
   - List missing sources and unmeasured gaps in one sentence each so the owner knows what to fill in.
3. Let the owner review in `/studio/bank/import` (or dry-run with `op-env-run bank-import -- mise exec -- bun tools/bank-import.ts mined.md --dry-run`).

## Gotchas

- Issue tracker search endpoints often return only the newest few changelog entries; read full status history before measuring delivery speed.
- Support-desk links on bugs may be release notifications rather than customer reports; verify before calling a bug customer-reported.
- If a source connector drops mid-run, report which lens lost its source instead of filling the gap from memory.

## References

- [evidence-gatherer.md](./references/evidence-gatherer.md) — parallel read-only per-source gathering brief and report format.
- [truth-checker.md](./references/truth-checker.md) — independent truth, grounding, confidentiality, and anti-slop verification checklist.
- [bank-import-output.md](../repo-resume-miner/references/bank-import-output.md) — `bank-import` v1 JSON schema, field limits, and Studio/CLI import commands.
