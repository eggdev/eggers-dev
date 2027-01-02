---
title: Studio resume workbench
status: proposed
date: 2026-12-31
screen: features/studio/web/resume-workbench.ts
prototype: apps/web/src/proposals/resume-workbench.ts
gallery: /gallery/proposal-resume-workbench
directions: [today, a, b, c]
adopted: ''
decided: ''
retired: ''
---

# Studio resume workbench

## Choose

Which direction: A, B or C? "A, but …" works too.

Recommended: **A**, because you can move a current role ahead of a past one and fix a weak line while reading the resume.

|                    | Thesis                              | Optimizes          | Gives up               |
| ------------------ | ----------------------------------- | ------------------ | ---------------------- |
| Today              | Every bullet has an open form.      | Direct typing      | Reading and role order |
| A: Inline dossier  | Edit one line in the document.      | Reading in context | Side-by-side sources   |
| B: Bank split desk | Keep the facts beside the draft.    | Comparing evidence | Space for the draft    |
| C: Section outline | Start with dates and bullet counts. | Balancing roles    | Full text at a glance  |

Renders: `docs/design/proposals/resume-workbench/`. View: `/gallery/proposal-resume-workbench`.

## Problem

Brendan wants the active Bar Savvy role ahead of an inactive role. Today he can edit bullet text, but cannot change a role’s priority or pick a different fact in place. The gallery uses fictional examples and simulates checks locally.

## Directions

**A. Inline dossier.** Read a single column at about 65 characters per line. Choose Primary role, Parallel venture, Earlier career or Omit from resume. Within a priority, current roles lead. Open one bullet to edit it, check the source or request a rewrite. Use “Add bullet from bank” to fill a gap.

**B. Bank split desk.** At 1024px and above, compare the draft with a sticky shelf of unused facts for the selected employer. Insert a fact or swap it for a bullet. On phones the shelf opens as a bottom sheet.

**C. Section outline.** Scan a numbered list of roles, dates and bullet counts above the summary. Expand a role to reorder, add or rewrite its bullets. Omitted roles stay available without taking a number.

## Subtraction pass

A hides editors until selected. B shows evidence for one employer. C collapses the prose. All three keep the phone toolbar to two rows, move secondary exports into a menu and drop passive labels and speculative page counts.

## Foundations review

| Direction      | Before                             | After                               | Why                         |
| -------------- | ---------------------------------- | ----------------------------------- | --------------------------- |
| Today, A, B, C | Phone controls clipped             | Wrap actions                        | Keep every action reachable |
| A, B, C        | Restoring lost priority            | Remember the prior setting          | Preserve role order         |
| A, B, C        | Unsupported claims slipped through | Check actor, dates and tenure       | Preserve attribution        |
| A, B, C        | Numbers matched across claims      | Bind action, unit, sign and cadence | Preserve meaning            |
| A, B, C        | Valid phrasing failed              | Accept supported “served as”        | Allow equivalent wording    |
| A, B, C        | Stale results could replace edits  | Invalidate pending snapshots        | Keep newer work             |
| A, B, C        | Failed sync displaced text         | Retain draft and confirmed copy     | Make retry safe             |
| A, B, C        | Deep links missed hidden facts     | Reveal and focus the cited fact     | Verify without losing place |

Rounds: 34. The last round returned no finding.

## Craft critique

| Direction | Observation                          | Adjustment                 | Lens        |
| --------- | ------------------------------------ | -------------------------- | ----------- |
| A         | Priorities drifted across roles      | Align the pickers          | Comparison  |
| B         | Selection depended on color          | Mark the chosen employer   | Recognition |
| B         | Dismissal lost the keyboard position | Return focus to the opener | Continuity  |
| C         | The summary pushed roles down        | Lead with the ledger       | Hierarchy   |

## Motion and hit-area verification

Emil flagged targets, dismissal and keyboard use. In Chromium at 390×844, phone targets measured at least 44px high and textareas used 16px type. A 48px pull let B’s sheet settle back. A 135px pull dismissed it. Drafts survived both motions. Tab cycled through seven controls and Escape restored focus. On desktop the employer buttons stayed put during keyboard selection. Edit feedback took 117ms and became immediate with reduced motion.

## Decision

## Spec

These requirements apply to whichever direction the owner chooses.

- Keep the public status and link on `/studio/profile/resume`. On `/studio/jobs/:id`, name the employer, retain requirement and keyword coverage below the resume, and restore scroll, draft and focus on return.
- Make Download PDF primary once text exists and Write resume primary while empty. Keep plain text, DOCX, Markdown, copy, save and earlier versions under Exports & versions. Confirm a full rewrite and show it pending.
- Before replacing confirmed text, check grounding and require Pangram’s 100% human classification for summary and bullet edits, insertions, swaps, rewrites and regeneration. Keep drafts on refusal or failed sync. Block writes offline.
- Link the summary to `/studio/profile?from=...&line=summary-main#profile-identity` and bullets to `/studio/bank/:projectId?fact=:factId&from=...&line=:bulletId#fact-:factId`. Reveal the target even beyond the initial eight facts. Browser Back restores the open editor without putting draft text in a URL.
