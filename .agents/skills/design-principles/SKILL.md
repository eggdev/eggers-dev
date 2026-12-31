---
name: design-principles
description: Eggers.dev SSR/Studio registers, mobile tabs, privacy defaults, and copy rules.
---
- Two registers: Public SSR HTML styled first byte (zero sync socket/auth flash, full SEO, omit chat island when model is off); Studio `effect/ui` web workbench where every career record is directly editable without an agent.
- Mobile-first density (`390x844`/`820x1180`/`1440x900`): URL-synced tabs over deep mobile scroll; overlay dropdowns (`CLS <= 0.01`); single `<h1>` job title under company header; `>=44x44px` touch / `>=40px` desktop targets; auto-prune blank drafts; never force synthetic dates onto timeless projects (use optional active flag + role dates).
- Privacy defaults: Bank imports/adds default public (`private: false`); detected tech enters as `suggested` until owner confirms; reference emails stay server-only (public `/references` renders name/title/employer + intro form).
- Live 2-3 `proposals/` code variants for UI changes; plain copy with action-first errors, zero stock openers or inflated ownership, and explicit skill-gap honesty.
