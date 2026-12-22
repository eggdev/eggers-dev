# Product genome

Eggers.dev separates two layers of design guidance. The **ergonomics kernel**
comes from the template: honest states, contrast floors, 44 by 44 pixel targets,
keyboard continuity, return paths, and token discipline.

The **product genome** belongs to Eggers.dev: one body of career evidence
serving both a calm server-rendered public page and a dense, low-latency studio
for jobs, companies, resumes, and the knowledge bank.

## Visual thesis

Eggers.dev reads like a quiet, well-typeset engineering dossier paired with a
fast triage desk. The public page lets the owner's shipped work and pitch hold
the room with zero marketing glare; the studio strips away dashboard theater so
long lists of jobs, companies, and facts scan cleanly on shared edges, with
every generated claim linked straight back to its evidence.

## References

| Reference       | Borrow                                                                 | Reject                                                               |
| --------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Relay study 06  | List-to-detail density, shared edges, and return continuity            | Dark palette lock-in, invented fields, and missing draft guards      |
| Plain dossier   | Single reading column, direct prose, and visible source attribution    | Decorative hero banners, badge walls, and competing primary buttons  |
| Keyboard ledger | Tabular numbers, instant SQL pagination, and inline status transitions | Card borders around every row and modal walls for single-field edits |

## Material and color

Eggers.dev uses near-black layered surfaces, quiet hairline rules, and a single
restrained lavender-blue accent reserved for brand identity, keyboard focus,
active navigation, and at most one primary action per view.

- Keep semantic role names in product code. Never leak hue names into roles.
- Express depth through lightness steps and subtle borders, not stacked drop
  shadows.
- Maintain WCAG AA contrast floors across both the public SSR page and every
  studio state, including skeletons, warnings, and prompt-injection alerts.

## Typography

Inter sets UI prose, headings, and controls; Geist Mono sets identifiers,
routes, commands, and shortcuts. Use at most two weights per screen and keep
visible text at 12 pixels or larger. Enable tabular numbers on every fit score,
count, date, salary range, and aligned table column.

## Signature moments

| Moment               | Surface                       | Feel                                                                        | Protect                                                      |
| -------------------- | ----------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Returning to the row | Jobs and Companies detail     | Detail returns on `gestureReturn` with filter, cursor, and focus intact     | Never reset list offset or drop active filters on back       |
| Direct stage change  | Job row and detail            | Inline picker opens on `snappy` with zero motion on keyboard arrow moves    | Never replace an editable stage control with a passive label |
| Grounded claim link  | Resume, Fit, and Project view | Inline evidence links stay calm beside every bullet, warning, or trap alert | Never hide source attribution behind a modal or invent facts |

## Platform idioms

Eggers.dev ships on web only (desktop rail and phone tab bar). Shared
design-system components keep optional `platformIdioms` metadata so imported
primitives stay consistent with the template without adding dead native code.

- **Web desktop:** fixed navigation rail, bounded reading width for detail and
  profile forms, inline hover and focus states, keyboard shortcuts, and crisp
  hairline dividers.
- **Web phone (390×844):** full-width single column, bottom tab bar, full-width
  detail navigation over lists, safe-area clearance, and 44×44 px touch targets.
- **Tablet (820×1180):** balanced spacing and continuous resizing without
  hiding phone-reachable actions.
