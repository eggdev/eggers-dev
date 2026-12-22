# 0016: Effect UI web app, pure Effect SQL backend, and scalable sync

- **Status:** accepted
- **Date:** 2026-12-21

## Context

The React/One client eagerly synced all 15 `jobs` models (including 20 KB postings) into RAM and IndexedDB, kept all five Studio tabs mounted, and rescanned postings and 1,599 companies on every render. On the backend, Drizzle wrapped `@effect/sql-sqlite-do`, empty `check-model` commits appended 36,318 no-op rows to `sync_events`, and `indexDirectoryBoards` emitted per-board deltas.

## Decision

1. Replace `apps/app` (React/One/Expo/NativeWind) with `apps/web` built on Effect 4.2 and Effect UI (`effect/ui`, Vite 8, StyleX, Tailwind v4), lazy-loading each studio route with zero hidden mounted tabs.
2. Replace Drizzle with pure `effect/sql` (`@effect/sql-sqlite-do@4.2.0` and `@effect/sql-sqlite-bun@4.2.0`), preserving all 28 active SQLite tables, column names, integer Unix ms timestamps, `0`/`1` booleans, JSON encodings, and legacy `__migrations_<pkg>` journals through a zero-filesystem bundled migrator.
3. Keep the small bank, profile, chat, preferences, and source tables synced live; drop eager organization sync for the seven heavy `jobs` models (`Job`, `Fit`, `Resume`, `InterviewPrep`, `Contact`, `BoardSummary`, `CompanyApplyGuide`) and serve them through six paginated SQLite-backed `/studio/query/*` routes invalidated by a tiny eager `StudioPulse` record.
4. Suppress empty `EventLog.commit` appends, remove 1-minute `check-model` churn, batch `indexDirectoryBoards` into one transaction per sweep, and add composite indexes and FTS5 search.
5. Adopt Clutch's shift-left verification suite (with Neighborhood's `repo-a11y`, `repo-craft`, `repo-keyboard`, `repo-react`, `sast-local`, and `check-files` improvements) while keeping `eggers-dev`'s Cloudflare Access gate, `Space`/`Laya` Durable Objects, and `Api` tombstone class intact.

## Consequences

- Zero React, One, Expo, NativeWind, Drizzle, `idb`, or `op-sqlite` code or dependencies remain in the repository.
- Existing Durable Object SQLite databases migrate in place with zero data loss and no wipe.
- Initial Studio boot downloads only small metadata and the active route chunk, and large datasets stay fast under pagination and FTS5 search.
- Public SSR stays per-request on Cloudflare Workers and mounts only the lightweight public chat island.

**Revisit if:** a native mobile client is scheduled or a single Durable Object exceeds SQLite storage/throughput limits.
