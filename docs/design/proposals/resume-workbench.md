---
title: Studio resume workbench
status: current
date: 2026-12-31
issue: '#250'
screen: features/studio/web/resume-workbench.ts
directions: [today, a, b, c]
adopted: a
tasteEntry: T-005
decided: 2027-01-02
---

# Studio resume workbench

## Choose

Brendan chose **A**. Current roles come first automatically, and you can fix a weak line while reading the resume.

|                    | Thesis                              | Optimizes          | Gives up               |
| ------------------ | ----------------------------------- | ------------------ | ---------------------- |
| Today              | Every bullet has an open form.      | Direct typing      | Reading and role order |
| A: Inline dossier  | Edit one line in the document.      | Reading in context | Side-by-side sources   |
| B: Bank split desk | Keep the facts beside the draft.    | Comparing evidence | Space for the draft    |
| C: Section outline | Start with dates and bullet counts. | Balancing roles    | Full text at a glance  |

The [archived phone and desktop renders](https://github.com/eggdev/eggers-dev/tree/50306230663dbc085710d995189fc5e2cb6b6c60/docs/design/proposals/resume-workbench) show the original editor and direction A with fictional examples.

## Problem

Brendan wanted the active Bar Savvy role ahead of a past role. The original editor let him change bullet text but gave him no way to adjust role priority or pick a different fact in place.

## Directions

**A. Inline dossier (adopted).** Read a single column at about 65 characters per line. Roles sort automatically in chronological order: Present roles first, then descending end date, then descending start date for overlapping or tied end dates, with role priority (`Primary role`, `Parallel venture`, `Earlier career`) as the final tie-breaker. Choosing `Omit from resume` moves a role into the footer disclosure and remembers its prior priority when restored. Open one bullet to edit it, check the source or request a rewrite. Use “Add bullet from bank” to fill a gap.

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

Brendan chose **A (Inline dossier)** on 2027-01-02 for [#250](https://github.com/eggdev/eggers-dev/issues/250).

> A is good. Auto sort the roles by end date (present is first in order) and if there is overlap sort by start date, order is lower

[Role ordering](https://github.com/eggdev/eggers-dev/pull/255) and [inline editing](https://github.com/eggdev/eggers-dev/pull/253) implement this choice. [T-005](../taste/005-inline-resume-editing.md) records the rule for future document editors.

## Spec

### Reading and exporting

Show the general resume under Profile and a tailored resume under its job. Lead with the public PDF status on the general resume. Keep Download PDF visible above a single column of confirmed text. Group other export formats, saved versions and full regeneration under Exports & versions. Ask before rewriting the whole document. Keep job requirements and keyword coverage below the tailored resume.

### Role order

Put Present first. For completed roles, sort by latest end month. When both roles are current or end in the same month, show the later start first. Put roles with neither date last. A role with an end month and no start month still belongs with completed work.

When both dates match, use Primary role, Automatic, Parallel venture, then Earlier career. Keep exact ties stable. Apply the same order when writing, reading, publishing and exporting. The role setting still guides how many bullets to write. Omit removes a role from the resume and leaves the source material in the bank. Offer a way to restore it.

### Editing and evidence

Keep each line readable until the owner opens it. Edit one summary or bullet at a time, with its supporting facts and confirmed wording close by. Let the owner inspect the original source, including a fact beyond the first eight, and return to the draft. Keep draft text out of URLs. Allow adding unused facts, replacing a bullet from the same role, moving bullets within a section, and removing a bullet while keeping the bank fact.

A rewrite proposes wording in the editor. Typing and rewriting leave confirmed text alone. Ask before discarding a draft or removing a bullet. On save, check the evidence and require Pangram’s 100% human classification for the full document before publishing new wording. A refusal or failed sync keeps the confirmed version available and lets the owner correct the draft.

### States and layout

Offer a write action when empty, a loading skeleton while fetching, and a retry on read failure. Keep the last confirmed document visible on refresh errors. Disable writes while offline. If only the model is disconnected, keep confirmed downloads available and disable model actions. Clear private state when access expires.

Use the design system’s text, headings, buttons, select, fields, alerts and skeletons. Keep one reading column on desktop and phone. Wrap the controls and place the priority selector beneath long role headings on narrow screens. Keep touch targets at least 44 px with 8 px between them. Use at least 16 px type in phone textareas.
