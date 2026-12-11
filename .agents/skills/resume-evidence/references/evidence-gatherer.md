# Evidence Gatherer (Read-Only Per-Source Subagent Brief)

Adapted from [austin-rt/resume-agent](https://github.com/austin-rt/resume-agent) `agents/evidence-gatherer.md` (MIT). Delegate one read-only subagent per source in parallel when mining a project across multiple systems (local git, GitHub PRs, issue tracker, docs).

## Brief Contents

Give each gatherer:

1. The single **source** to read (e.g., local repo path, GitHub org/repo, issue tracker project, wiki space).
2. The owner's **identities** in that source (git author emails, GitHub handle, tracker user).
3. The **repositories / organizations** in scope and the **date range** (`since` / `until`).

## Rules

1. **Strictly read-only.** Never modify, comment, react, transition, push, or create anything in the source. Zero telemetry.
2. **Pull only the owner's work** within the date range: non-merge commits (using committer dates), authored and reviewed pull requests, completed tickets/bugs, docs created or edited, or outcome/recognition notes.
3. **Keep stable source references** (`repo@hash`, PR URL, issue URL, file path + lines) for every collected item so the parent synthesizer can audit truth.
4. **Scrub confidential and regulated data immediately:** leave out customer/partner/vendor names, unapproved dollar figures, internal-only hostnames, secrets, `.env` values, and any PII/PHI/financial account records.
5. **Stop once the date range is covered.**

## Return Shape

Return findings in this exact structure:

```text
SOURCE: <what was read>
COLLECTED: <count by type: commits, PRs authored, PRs reviewed, issues, docs>
DATE RANGE: <first YYYY-MM to last YYYY-MM>
SHIPPED VERIFICATION: <verified count / total, or "not applicable">
ITEMS:
- [<date>] [<type>] [<shipped: yes|no evidence>] (<source_ref>): <short factual summary>
NOT REACHED: <what the brief asked for that this source could not provide, or "none">
```
