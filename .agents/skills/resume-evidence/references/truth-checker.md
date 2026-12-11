# Truth Checker (Independent Audit Checklist)

Adapted from [austin-rt/resume-agent](https://github.com/austin-rt/resume-agent) `agents/truth-checker.md` and `skills/tailor-resume/write.md` (MIT), aligned with Eggers.dev Hard Invariant 4. Run this check independently on every drafted `bank-import` block or tailored resume before saving or sending. Report findings only; fix in a separate pass.

## Audit Steps

1. **Trace every claim to evidence.** Every project `context`, `action`, `result`, `learning`, `fact.text`, `technologies[]` item, and resume bullet must trace to inspected source files, verified shipped commits/PRs, or owner-confirmed knowledge bank entries.
2. **Check every number and unit.** Verify no number was rounded up, invented, extrapolated from a local microbenchmark to production, or stripped of its qualifier (`~`, `up to`, `in local tests`). Estimates never appear as confirmed facts — move them to `tier: "bank+question"`.
3. **Check titles, employers, dates, and timeline.**
   - Verify exact employer name, role title, and `YYYY-MM` start/end dates (committer dates or owner-confirmed dates; `"confirm"` when end month is unknown).
   - Flag unintended timeline gaps, unexplained full-time overlaps beyond a handover month, or roles with mismatched employer/title attribution.
4. **Check ownership qualifiers.** Verify verbs match evidence (`helped`, `contributed to`, `implemented` vs `led`, `architected`, `owned`). Never upgrade partial contribution to sole ownership.
5. **Check confidentiality & regulated data.** Flag any leaked ticket key, customer/prospect/partner name, unapproved revenue/dollar figure, internal-only hostname, secret/token, or PII/PHI record.
6. **Check anti-slop & screener-hostile wording:**
   - Flag generic AI filler verbs and buzzwords (`spearheaded`, `leveraged`, `orchestrated`, `championed`, `revolutionized`, `synergized`, `delved`, `holistic`, `robust`, `seamless`, `cutting-edge`, `best-in-class`).
   - Flag tacked-on participial fluff (`, ensuring ...`, `, resulting in improved efficiency`, `, driving excellence`) that states no concrete outcome.
   - Flag rhythmic lists of three kept purely for cadence rather than factual accuracy.
   - Flag repetitive bullet openings or identical syntactic templates across every bullet in a role.
   - Flag vague claims that carry neither a verified number nor a concrete noun (named system, tool, standard, workflow, or observable outcome).
7. **Check `bank-import` v1 limits.** Verify `version === 1`, valid `role.kind` (`"job"` or `"side"`), no `"confirm"` left unresolved before final import, and all string lengths within `packages/bank/contract/limits.ts` (`fact ≤ 500`, `part ≤ 4000`, `scope ≤ 160`, `technology ≤ 60`).

## Report Shape

Report one finding per problem, most serious first:

```text
LINE: <the exact fact, field, or resume line>
PROBLEM: <no evidence | unshipped work | changed number | estimate shown as fact | stronger claim than evidence | wrong title | wrong dates | wrong employer | confidential leak | keyword without proof | machine-written wording | same shape | vague claim | limit exceeded>
EVIDENCE: <closest verified source snippet or bank entry, or "none">
```

End with `PASS` only when zero problems are found.
