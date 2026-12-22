# Spatial archetypes

Start every screen from its spatial archetype, not from a component catalog.
Each domain object declares its archetype, leading facts, direct edits, and
deleted chrome beside its contract in `packages/<name>/contract/presentation.ts`.

Measure viewport chrome budgets with `auditOptics` in
[filmstrip.ts](../../packages/journeys/testing/filmstrip.ts).

## Canonical archetypes

| Archetype                 | What leads                                                 | Direct manipulation                                                 | Delete this chrome                                                 | Chrome budget (desktop / mobile) | Return continuity                                              |
| ------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------- | -------------------------------------------------------------- |
| `triage-stream`           | Scannable rows with the decision-changing fact first       | Inline property pickers, dual-threshold swipe, contextual More menu | Row card borders, persistent delete buttons, always-open composers | 22% / 18%                        | Restore query, filter, scroll offset, and focused row          |
| `focus-surface`           | One document, record, or long-form object at reading width | Inline editing beside values, contextual formatting, direct save    | Competing toolbars, floating stat cards, duplicate titles          | 16% / 14%                        | Restore reading position, selection, and protected drafts      |
| `live-instrument`         | Current status, anomaly, or live metric trend              | Direct range scrubbing, unit switching, inline threshold controls   | Heavy card grids around single numbers, redundant legends          | 20% / 16%                        | Restore time window, pinned series, and drill-down anchor      |
| `direct-canvas`           | The spatial artifact, board, map, or timeline itself       | Direct drag, pan, zoom, and selection handles on the object         | Permanent side inspector walls, toolbar clutter above canvas       | 14% / 12%                        | Restore pan, zoom, selection, and active layer                 |
| `headerless-conversation` | Readable transcript and composer kept above the keyboard   | Inline action buttons and receipts beside each agent result         | Persistent top header bar, redundant status banners                | 12% / 14%                        | Restore draft text, live scroll follow mode, and linked target |
| `focused-flow`            | One step, one clear choice, and visible progress           | Inline validation, direct option selection, keyboard submit         | Navigation rail, tab bar, tangential upsell links                  | 12% / 12%                        | Preserve entered input on refusal, retry, or back              |

## Subtraction pass

Run this pass before opening a design proposal or shipping a screen change.

1. Name the single fact that changes the user's next decision and give it the
   highest contrast and width.
2. Delete every border that separates things that never change independently.
3. Move occasional actions into contextual More, right click, or keyboard
   shortcuts instead of lining buttons across a toolbar.
4. Replace passive labels plus edit modals with direct inline controls where
   permissions allow.
5. Verify the measured chrome share stays within the archetype budget at both
   phone and desktop widths.
