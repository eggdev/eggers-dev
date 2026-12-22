# Feel specimens

Feel specimens stay in every project as permanent interaction contracts. Unlike
throwaway prototypes, they define how gestures, springs, and haptics behave on
web and native.

`clutch design context` includes matching specimens in each agent brief.
`tools/check-design-context.ts` checks each YAML file against
[motion.ts](../../../packages/design-system/ui/motion.ts) and the canonical
archetypes in [archetypes.md](../archetypes.md).

## Schema

```yaml
id: sheet-dismissal
title: Sheet dismissal with velocity handoff
surfaces: [detail, sheet, collection]
archetypes: [triage-stream, focus-surface]
spring: sheet
returnSpring: gestureReturn
haptics:
  threshold: threshold
  dismiss: selection
gesture:
  interruptible: true
  scrollOwner: inner-content-first
  thresholds:
    shortPullPx: 48
    longPullPx: 120
    dismissVelocityPxPerSec: 650
invariants:
  - A short pull snaps back to rest.
webReference: packages/design-system/ui/web/sheet.ts
nativeReference: packages/design-system/ui/native/sheet.ts
proof: packages/journeys/testing/motion.ts
```

Every `spring` and `returnSpring` names a key of `springPresets`. Every value
under `haptics` names a key of `hapticCadence`.
