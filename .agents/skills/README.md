# Repository skills

Use these local paths when a same-named global skill is also installed. This
repository owns these versions; updates include referenced files, helpers and
tests together. Git history records their provenance. Do not silently overwrite
global skills or other repositories when maintaining this suite.

- [deliver](./deliver/SKILL.md): own one task through its authorized destination.
  Its [command index](./deliver/references/commands.md) names the repeatable
  command for each step.
- [setup-verification](./setup-verification/SKILL.md): create or maintain the one
  committed verify executor and its journeys. This is the only authoring entry point.
- verify: execute this project's existing proof and cleanup. The project generates
  `.agents/skills/verify/SKILL.md`, so sync does not ship it.
- [audit-codebase](./audit-codebase/SKILL.md): investigate code risks and report findings.
- [design-proposal](./design-proposal/SKILL.md): show today's screen next to 2 or 3
  directions in the app, let the owner pick one, build against it, then retire it.
- [ats-systems](./ats-systems/SKILL.md): how Greenhouse, Lever, Workday, Ashby and iCIMS parse, screen, rank and publish, from their own docs.
- [big-org-recruiter](./big-org-recruiter/SKILL.md): judge a resume, story or job fit by the
  hiring guidance of Google, Amazon, Meta, Apple, Netflix, Stripe and Microsoft, cited by page.
- [resume-writing](./resume-writing/SKILL.md): research-backed resume bullet composition,
  word choice, keyword placement and structure rules (from `resumx/skills`, MIT licensed — see [LICENSE](./resume-writing/LICENSE), scoped to Eggers.dev Hard Invariant 4).
- [resumx](./resumx/SKILL.md): Resumx Markdown-to-PDF/HTML/DOCX resume syntax, views,
  tags, auto-fit pagination and CLI usage with `RESUMX_TELEMETRY=0 DO_NOT_TRACK=1` enforced (from `resumx/skills`, MIT licensed — see [LICENSE](./resumx/LICENSE)).
- [repo-resume-miner](./repo-resume-miner/SKILL.md): evidence-first per-project codebase
  mining powered by the offline `tools/repo-evidence.ts` scanner, with L1–L4 depth scoring,
  anti-inflation review and `bank-import` v1 handoff (adapted from `ZhangJYe/repo-resume-miner`,
  MIT licensed — see [LICENSE](./repo-resume-miner/LICENSE); zero telemetry).
- [resume-evidence](./resume-evidence/SKILL.md): multi-source per-project and work-history
  evidence gathering, squash/rebase-safe shipped verification, confidentiality scrubbing,
  independent truth-checking and `bank-import` v1 handoff (adapted from `austin-rt/resume-agent`,
  MIT licensed — see [LICENSE](./resume-evidence/LICENSE); strictly read-only, zero telemetry).

Copying these skills does not activate a background workflow.
