---
name: design-principles
description: Apply Eggers.dev UI, typography, progressive-disclosure, and copy rules mined from 122 owner rulings before changing public or Studio screens.
---

# Eggers.dev Design Principles

Use this decision procedure before proposing or modifying any surface in `apps/web/`, `features/public-page/`, `features/studio/`, or `packages/design-system/`.

## 1. Two Spatial Registers on One Token System

- **Public page (`features/public-page/`, `apps/web/lib/public-page/routes.ts`):** Editorial, server-rendered HTML styled from the first byte with zero client sync socket, zero auth flash, and full SEO metadata (`/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/resume.pdf`, `/writing`). When the chat model is disconnected, omit the chat island completely rather than rendering a dead input.
- **Studio (`features/studio/`):** High-density, single-owner workbench built on `effect/ui` and `@repo/design-system/ui/web/` primitives. Everything the owner edits routinely (name, headline, pitch, how-I-work, roles, CARL stories, facts, references, writing, preferences) must be directly editable in Studio without asking an agent.

## 2. Progressive Disclosure and Mobile-First Density

Owner rulings from `owner_oracle.db` enforce strict spatial discipline across `Phone` (`390x844`), `Tablet` (`820x1180`), and `Desktop` (`1440x900`):

1. **Tabs over deep mobile scroll:** Never stack four CARL story textareas above `Facts` and `Technologies` in a 1,800px vertical column on mobile. Group secondary panels behind accessible tabs with URL-synced state.
2. **Anchored dropdowns over layout-shifting rows:** Autocomplete and technology suggestions use overlay/dropdown lists rather than inline block rows that push content down (`budgets.layoutShift: 0.01` in `clutch.yaml`).
3. **Zero duplicate headings:** On `/studio/jobs/:id`, the top header shows the company context while the page `<h1>` holds the job title once.
4. **Hit-target floors:** Coarse-pointer touch controls meet `>= 44x44px` (including public header links on Phone WebKit), and desktop chip/action buttons meet `>= 40px`.
5. **Auto-prune blank drafts:** Backing out of an untouched "Add a role" or "Add a project" flow removes the blank record rather than leaving `Untitled role` debris in the bank.

## 3. Public-by-Default Authoring, Explicit Opt-In Privacy

- Imported or newly authored bank roles, projects, facts, and credentials default to **public** (`private: false`). Never default imports to private and force dozens of manual toggles.
- Technology detections enter as **suggestions** (`suggested`) that the owner explicitly confirms or dismisses; never auto-attach unconfirmed technology chips to public projects or resumes.
- Work-reference contact emails (`packages/references/`) stay strictly server-side; public `/references` renders names, titles, employers, and an introduction request form only.

## 4. Real-Code Proposals and Plain Copy

- **Live prototypes, never external canvas tools:** Per [0004](../../../docs/contributing/decisions/0004-no-design-canvas-tool-for-proposals.md), visible UI changes build 2 to 3 divergent directions in a development-only `proposals/` route on the real design system (`check-proposals` and `check-design-context` validate proposals and taste alignment).
- **Plain, honest copy:** `check-copy` enforces `tools/copy-rules.yaml`. Error messages state what happened and start a sentence with the concrete next action. Resume and fit prose follow `packages/jobs/contract/prose-slop.ts`: zero stock openers ("Responsible for", "Served as"), zero inflated ownership (keep team/product subjects and qualifiers like "nominated" vs "won"), and explicit honesty on missing or adjacent skills.
