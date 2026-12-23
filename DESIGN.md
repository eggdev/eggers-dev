# Design a screen around the work

Eggers.dev separates the template's **ergonomics kernel** (honest states,
contrast, 44 by 44 pixel targets, return paths, and token checks) from its
**product genome** in [genome.md](./docs/design/genome.md).

Start with the [person and task](./docs/design/ux.md#screens), the
[product genome](./docs/design/genome.md), the matching
[spatial archetype](./docs/design/archetypes.md), the
[taste ledger](./docs/design/taste/README.md), and any co-located
`packages/*/contract/presentation.ts` contract.

For a working list, start with the [workspace composition](./docs/design/workspace.md).
Check the rendered task after replacing the starter with your own data.

## UI rubric

The owner-approved bar for every screen.

### Text

- Delete text the user can act without. Keep plain, literal copy: no slogans,
  cute headings, or "X, not Y" phrasing. One term per concept, and no
  codebase or tech jargon on screen.
- Put secondary explanations in tooltips, not sublabels. Show each fact once
  per page. One label per HTML input; an error line only for errors.
- Use exact action labels, such as "Create X", not "Submit". No eyebrow
  labels, no zero-padded numbering ("01", "02"), no all caps. Never join
  words with separator characters (`·`, `|`).

### Less UI

- Keep chrome minimal. Delete low-value counts, timestamps, KPI tiles and
  share bars unless they are actionable. Use the fewest borders possible and
  never nest them. No colored left-border accents. Badges only for exceptions.
- Color only for meaning. No glows, gradients, pulsing dots or decorative
  icons. Never use `IconSparkles`.
- Hide inapplicable sections. Show an empty state and a call to action only
  when the user can add the missing data.
- Charts use straight lines, square marks, and always show isolated points.

### Consistency

- Reuse existing components across sibling pages. One strong visual anchor
  per view. Prefer logos over words for brands and integrations when a logo
  is available. Monospace only for literal machine text; dropdown and menu
  options use the body font. Delete obsolete plumbing and zombie code with
  removed UI.

## Load-bearing rules

- **Start from the domain object.** Pick a
  [spatial archetype](./docs/design/archetypes.md) before shopping for controls.
  Run a subtraction pass and delete chrome that hides the decision.
- **Show the work first.** Give the list, map, document or comparison the
  most space and contrast. Align related facts on shared edges. Group with
  spacing first. A border should separate things that can change independently.
- **Expose actions in context.** A destination gets a link. Put frequent
  edits beside their values and occasional actions under More. Reveal
  advanced filters on demand and leave active constraints easy to clear.
  A reading view can have no primary button. Two equal choices in a
  comparison deserve equal weight.
- **Keep the path continuous.** Use the [shared shell](./docs/design/layout-and-shell.md)
  and [interaction defaults](./docs/design/interaction-defaults.md). On a
  phone, give the work the full width and open detail over it. Back should
  restore the query, selection, reading position and focus.
- **Use the system.** Eggers.dev uses near-black layered surfaces, quiet
  hairlines, Inter and Geist Mono. Reserve lavender-blue for brand, focus,
  active navigation and at most one primary action. Pick
  [color roles](./docs/design/tokens.md) and
  [type, spacing and motion](./docs/design/type-space-motion.md) by purpose,
  and keep feel specs in [specimens](./docs/design/specimens/README.md).
  Raw values and custom component skins break theme changes.

## Common UI mistakes

- Replacing a row of filled buttons with outlines leaves the same decisions
  competing. Move each action to the point where it becomes useful.
- A placeholder disappears. Give fields persistent labels and icon controls
  accessible names. Keep keyboard focus visible, touch targets at least
  44 by 44 pixels, and a visible alternative to hover and gestures.
- A second submit while saving can repeat the write. Show pending, failure
  and recovery [where the action happened](./docs/design/ux.md#honest-states).

## Components

- Folders: `packages/design-system/ui/web`, `packages/design-system/ui/native`
- Outside the system: `ix-*`

Use the [chooser](./docs/design/components.md) for the task, then the linked
options and metadata for the API. Use explicit button variants and layout-only
classes on shared components. [Design lint](./docs/contributing/setup/lint-rules.md#design-system-components)
reads the index built from these folders. For an existing app, [check coverage](./docs/contributing/design-adoption.md)
before assuming the starter's components or gates apply.

## Pre-handoff UI checklist

[Exercise the path and inspect the renders](./docs/design/ux.md#done-for-a-visible-change).
If the first thing you see is a toolbar, find what it pushed out of view.
