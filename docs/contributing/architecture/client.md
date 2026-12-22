# Client

How client code is written. Client code runs in the browser:
`apps/web`, `features/`, and the `ui/`, `contract/` and client `commands/` of
each package.

| Question                                | Answer                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------- |
| Which framework?                        | Effect 4.2 + Effect UI (`effect/ui`, `effect/ui/html`) with zero React    |
| Which profile ships in this repository? | Web-only in `apps/web` (Vite + Cloudflare Worker SSR for `/`)             |
| Where does a screen read?               | `ClientSync` streams (`packages/sync/ui/client.ts`) and `/studio/query/*` |
| How does a screen write?                | Effect UI `Command` services calling `ClientSync.run(...)`                |
| Which IDs and times does a screen pass? | Generated via Effect `Clock` and `SecureRandom` in commands               |
| How does a route open?                  | Through typed `WebRoute` matching in `apps/web/src/app.ts`                |
| How does client code use the contract?  | Plain TypeScript (`contract/*.ts`)                                        |
| Where do the shared parts live?         | `packages/design-system/ui/web/`                                          |

## Effect UI core

- Each feature keeps its `Model`, `Message`, `Command`, `Subscription`,
  `definition`, `logic`, and layers in `features/<name>/model/`, and keeps
  thin rendering views in `features/<name>/web/`.
- Screens compose `@repo/design-system/ui/web/*` components exclusively (no
  raw HTML controls styled inline with utility classes).
- Large collections (`Jobs`, `Companies`, `Applications`) paginate on the
  server via `/studio/query/*` with bounded 25-row pages, cursors, and FTS5
  search, keeping heavy records (`Job`, `Fit`, `Resume`, `InterviewPrep`,
  `Contact`, `JobContact`, `BoardSummary`, `CompanyApplyGuide`) off the `/sync`
  stream.
- Live invalidation comes through the lightweight `StudioPulse` sync record.

## Client sync pool

The client sync runtime lives in `packages/sync/runtime/pool.ts` and
`packages/sync/runtime/transport.ts`, exposed to Effect UI screens through
`packages/sync/ui/client.ts` (`ClientSync`, `watchSnapshot`).

- Pending writes track confirmation and rejections cleanly through
  `isPending(txId)`, `onPending`, `lastRejection()`, and `watchRejection`.
- `packages/sync/ui/studio-http.ts` provides the `StudioHttp` Effect service
  used by `/studio/query/*` and `/studio/boards/*` calls.
- When the server closes a socket with code `4401` (`SessionEnded`) or returns
  `ServerBehind`, the transport resets state cleanly without losing queued
  owner writes.

## Design system

`packages/design-system/ui/web/` holds the shared components, such as `button`,
`field`, `textArea`, and `workspace`, and `theme.css` holds the tokens. See
[styling](./styling.md).

## What to read when changing it

- `apps/web/src/app.ts` and `apps/web/src/studio-screens.ts`
- `apps/web/lib/public-page/routes.ts`
- `packages/sync/ui/client.ts` and `packages/sync/runtime/pool.ts`
- [Client performance](./client-performance.md)
- [Lint rules for client code](../setup/lint-rules.md#client-code)
