---
name: project-goals
description: Eggers.dev 4 hard invariants, DO SQLite boundaries, model routing, and untrusted listing defense.
---
- 4 invariants: `one-copy` (single `enam` `Space` SQLite Durable Object, live SSR, explicit post publish); `private-stays-private` (zero private rows, jobs, fits, resumes, drafts, ref emails, or Studio chats on `/public/*` or `Internal`); `only-the-owner-writes` (owner Access auth on Studio, per-route machine tokens, `403` on `readonly` MCP writes); `nothing-invented` (every claim/number/tech cites bank facts).
- Storage & sync: Pure `effect/sql` in DO SQLite only (never add Postgres, Neon, Drizzle, React, or Expo; finish SQLite cleanly before launch); additive zero-loss migrations; keep heavy `jobs` tables off `/sync` behind cursor-paginated `/studio/query/*` + `StudioPulse` (flag/sort strong fits in Studio, no push/email daemons).
- Models & listings: Local `muse-glimmer-1.5-30b` primary + `workers-ai` fallback + spend ledger (`off` locally); deterministic hard stops + `Laya` container before LLM fit; untrusted listings fire `promptAlerts`, halt auto-resume, and scrub trap words.
