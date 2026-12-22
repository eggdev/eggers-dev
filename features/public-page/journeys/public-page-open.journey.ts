/**
 * public-page-open: A visitor opens the public page of an owner who has not written a profile yet, and a search engine finds nothing to index there or in the studio.
 * State: retained
 * Contract: Profile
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
 * | Read the server HTML of `/studio` and an unknown address | Each asks not to be indexed or followed, and the unknown address answers 404 | `serverHead` assertions |
 *
 * Driver: `mise exec -- bun run journey public-page-open`
 * Limits: it proves the page before the first edit. The `one-copy` journey proves the page with a profile and its head. The unit tests of `apps/app/lib/public-page/` prove `robots.txt`, the sitemap and each tag.
 */
import * as Journey from '@repo/journeys/testing/journey';
import * as Steps from '@repo/journeys/testing/steps';

/** The head of a page that a search engine must not index or follow. */
const privatePage = { robots: 'noindex, nofollow', canonical: null, structuredData: null };

export const publicPageOpen = Journey.journey('a visitor opens a public page that is not set up', [
  Steps.open('/'),
  Steps.see(Steps.heading('This page is not set up', 1)),
  Steps.gone(Steps.heading('Ask about', 2)),
  Steps.webOnly(Steps.accessible('public page'), 'axe reads a web page'),
  Steps.shot('public-page'),
  Steps.serverHead('/', {
    status: 200,
    title: 'This page is not set up',
    description: null,
    robots: 'noindex',
    canonical: null,
    structuredData: null,
  }),
  Steps.serverHead('/studio', { status: 200, ...privatePage }),
  Steps.serverHead('/no-such-page', { status: 404, ...privatePage }),
]);
