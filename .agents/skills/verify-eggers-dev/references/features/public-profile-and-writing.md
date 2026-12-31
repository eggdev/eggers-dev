# Public Profile and Writing

## Surface and entry points

- **Web Worker & SSR routes:** `apps/web/lib/worker-handler.ts`, `apps/web/lib/public-page/routes.ts`, and `apps/web/lib/public-page/read-public.ts` render `/`, `/writing`, `/writing/:slug`, `/references`, `/resume.pdf`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `/version`.
- **Packages & Studio editors:** `packages/profile/` owns the single owner profile record; `packages/writing/` owns draft saving, explicit publication, unpublishing, and public article reads; `features/public-page/` and `features/studio/` own the rendered HTML and Studio screens (`/studio/profile`, `/studio/writing`, `/studio/writing/new`, `/studio/writing/:id`).
- **Verifiable DOM selectors:** `aria-label="Navigation"`, `aria-label="Contact details"`, `aria-label="Work references"`, `aria-label="Loading posts"`, `aria-label="Loading profile"`.

## Invariants and contracts

- **`one-copy` (`docs/contributing/architecture/primitives.yaml`):** Profile edits committed in Studio appear on `/` on the next HTTP request with no publish step and no stale edge cache (`cache-control: private, no-cache`).
- **Explicit publication gate for Writing:** Unpublished drafts (`published_at IS NULL`) return `404` on `/public/writing/:slug` and omit from `/public/writing`, `/`, and `/sitemap.xml` until `writing/publish-post` commits.
- **Exact-SHA build identity & CSP:** `GET /version` returns `no-store` JSON `{ service: "eggers-dev-web", revision, apiRevision }`, and every HTML response carries SHA-256 inline-script CSP hashes from `apps/web/lib/security-headers.ts`.

## Executable proof

```sh
mise exec -- bun test apps/web/lib/worker-handler.test.ts apps/web/lib/security-headers.test.ts apps/api/src/writing.test.ts
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey one-copy
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey public-page-live
JOURNEY_ALL_DEVICES=1 mise exec -- bun run journey writing-publish
```

## Failure modes and negative controls

- Touching `apps/web/src/**`, `features/*/web/**`, or `packages/design-system/ui/**` triggers visual screenshot and design-proposal gates (`tools/github/screens-gate.ts`, `tools/github/proposals-gate.ts`); verify `CLS < 0.01` and `>= 44x44px` touch targets on `Phone` WebKit.
- Negative control: unpublish a published post in `features/studio/journeys/writing-publish.pw.ts` and confirm `/writing/:slug` immediately reverts to `404` with `noindex, nofollow`.
