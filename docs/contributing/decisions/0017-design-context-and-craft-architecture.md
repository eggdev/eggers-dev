# 0017: Design context and craft architecture

- **Status:** accepted
- **Date:** 2026-12-22

## Context

Eggers.dev adopts Clutch `v2.58.1`'s shift-left design-context layer on top of
the Effect UI rebuild (`0016`). Earlier design docs focused on avoiding
mistakes (tokens, contrast, honest states, accessibility) without structured
records for product art direction, spatial archetypes, feel specimens, or
domain presentation contracts.

## Decision

Eggers.dev adopts the four design-context layers from Clutch `v2.58.1`:

1. **Taste ledger.** Durable visual judgments live in `docs/design/taste/`
   (`T-NNN`). Proposals can reference `tasteEntry` and include an optional
   `Craft critique` table validated by `tools/check-proposals.ts`.
2. **Executable feel specs.** `packages/design-system/ui/motion.ts` defines
   shared spring presets, haptic cadence, and a deterministic solver alongside
   `--ease-spring-*` tokens in `theme.css`. Permanent feel specimens live in
   `docs/design/specimens/`, and `packages/journeys/testing/filmstrip.ts`
   captures timed frames and `auditOptics` metrics.
3. **Product genome and platform idioms.** `docs/design/genome.md` captures
   Eggers.dev's own visual thesis, typography, materials, and signature
   moments, separate from the template ergonomics kernel. Optional
   `platformIdioms` metadata documents deliberate divergence on shared
   components.
4. **Domain grammars.** `docs/design/archetypes.md` defines six canonical
   spatial archetypes with measurable chrome budgets. Co-located
   `packages/*/contract/presentation.ts` modules declare leading facts, direct
   edits, and deleted chrome for `Job`, `Project`, and `Profile` without
   changing `contract.json`.

`tools/check-design-context.ts` runs as a blocking check in `checks` and
`checks-fast`, and `tools/agent-hooks/after-edit.ts` re-runs it on edits to
design-context files. Because Eggers.dev has no `apps/cli`, the PreToolUse
`inject-design-context` hook stays safely inert until a brief compiler exists.

## Consequences

- Design decisions compound in `docs/design/taste/` and
  `docs/design/specimens/` instead of disappearing when PRs close.
- Spring presets and optical audits work across browser tests and journeys
  without altering `contract.json` or runtime behavior.
- Agents maintain `docs/design/genome.md`, `docs/design/taste/`, and
  co-located `presentation.ts` contracts as screens evolve.

**Revisit if:** `check-design-context` produces noisy false positives after
two weeks of observation, or Eggers.dev adds a dedicated brief compiler CLI.
