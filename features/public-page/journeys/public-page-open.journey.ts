/**
 * public-page-open: A visitor opens the public page of an owner who has not written a profile yet, and a search engine finds nothing to index there or in the studio.
 * State: retained
 * Contract: docs/contributing/architecture/owner-edits-profile.md
 * Actor and platform: a visitor with no session, web
 * Entry: the `/` route
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: each run gets an organization of its own through the development identity, so its owner has no profile. It writes nothing.
 * Budget: 30 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open the public page | The page says that it is not set up, shows no chat, and axe finds no violation | heading assertions, axe check, `public-page` screenshots |
 * | Read the server HTML of `/` | It asks not to be indexed, and holds no canonical address, no description and no structured data | `serverHead` assertion |
 * | Read the server HTML of `/studio`, `/notes` and an unknown address | Each asks not to be indexed or followed, and the unknown address answers 404 | `serverHead` assertions |
 *
 * Driver: `mise exec -- bun run journey public-page-open`
 * Limits: it proves the page before the first edit. The `one-copy` journey proves the page with a profile and its head. The unit tests of `apps/app/lib/public-page/` prove `robots.txt`, the sitemap and each tag.
 */
import { journey } from '@repo/journeys/testing/journey';
import {
  accessible,
  gone,
  heading,
  open,
  see,
  serverHead,
  shot,
  webOnly,
} from '@repo/journeys/testing/steps';

/** The head of a page that a search engine must not index or follow. */
const privatePage = { robots: 'noindex, nofollow', canonical: null, structuredData: null };

export const publicPageOpen = journey('a visitor opens a public page that is not set up', [
  open('/'),
  see(heading('This page is not set up', 1)),
  gone(heading('Ask about', 2)),
  webOnly(accessible('public page'), 'axe reads a web page'),
  shot('public-page'),
  serverHead('/', {
    status: 200,
    title: 'This page is not set up',
    description: null,
    robots: 'noindex',
    canonical: null,
    structuredData: null,
  }),
  serverHead('/studio', { status: 200, ...privatePage }),
  serverHead('/notes', { status: 200, ...privatePage }),
  serverHead('/no-such-page', { status: 404, ...privatePage }),
]);
