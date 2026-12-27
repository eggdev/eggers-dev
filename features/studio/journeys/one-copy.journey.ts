/**
 * one-copy: The owner types a name and a headline in the studio, and a visitor's next load of the public page shows both, with no publish step.
 * State: retained
 * Contract: Profile, profile/edit
 * Actor and platform: the dev actor in the studio, then a visitor in a second browser context with no local data, web
 * Entry: a cold deep link to `/studio/profile`, then `/` on the second device
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: each run gets an organization of its own through the development identity, and the public page reads the profile of that organization. Delete `.data/` to drop them all.
 * Budget: 60 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open the profile of a new owner | The form shows, and axe finds no violation | heading assertion, axe check, `profile-open` screenshots |
 * | Type a name and a headline, then leave the field | The status line says "All changes saved": the server confirmed the edit | text assertion |
 * | A visitor opens the public page in a new browser context | The page shows the name and the headline | heading and text assertions, axe check |
 * | A search engine reads the server HTML of `/` | The title, the description, the canonical address and the structured data come from the profile | `serverHead` assertion |
 * | Type a search title, then leave the field | The title and the Open Graph title of `/` are the search title | text and `serverHead` assertions |
 * | Turn off "Show this page in search engines" | `/` asks not to be indexed or followed, has no canonical address, and the sitemap lists no page | `serverHead` assertions |
 * | Turn the switch on again | `/` asks to be indexed again, and the sitemap lists it | `serverHead` assertions |
 *
 * Failure condition: the public page shows "This page is not set up", or an older name, after the studio said "All changes saved".
 * Driver: `mise exec -- bun run journey one-copy`
 * Evidence: the Playwright list output, the screenshots in `test-results/visual/`, and a trace and the axe report in `test-results/journeys/` on failure
 * Limits: it proves the name, the headline, the search title and the switch. The unit tests of `apps/app/lib/public-page/seo.test.ts` prove the description, the preview image and the escaping. The unit tests of `packages/profile` prove the other fields, the checks and the public fields of the route. The second device has no local database, so the page that it shows came from the server. The public chat shows only with a model key, so this journey does not look for it: `apps/app/lib/public-page/source.test.ts` proves when it shows. The native run has one device, so it proves only the edit.
 */
import * as Journey from '@repo/journeys/testing/journey';
import * as Steps from '@repo/journeys/testing/steps';

const name = 'Avery Lindqvist';
const headline = 'Data engineer who keeps pipelines quiet';
const searchTitle = 'Avery Lindqvist, data engineer in Oslo';
const inSearch = 'Show this page in search engines';

const axe = 'axe reads a web page';
const oneDevice = 'a native run has one device';

export const oneCopy = Journey.journey('a profile edit in the studio shows on the public page', [
  Steps.open('/studio/profile'),
  Steps.see(Steps.heading('Profile', 1)),
  Steps.see(Steps.text('Add your name to publish your public page.')),
  Steps.webOnly(Steps.accessible('profile open'), axe),
  Steps.shot('profile-open'),
  Steps.fill(Steps.field('Name'), name),
  Steps.fill(Steps.field('Headline'), headline),
  // Leaving the field saves it at once, without the pause after typing.
  Steps.tap(Steps.field('Name')),
  Steps.see(Steps.text('All changes saved')),
  Steps.webOnly(Steps.onSecond(Steps.open('/')), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.heading(name, 1))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.text(headline))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.accessible('public page with the profile')), oneDevice),
  Steps.onSecond(Steps.serverHead('/llms.txt', { status: 200 })),
  // The profile has no pitch, so the headline describes the page.
  Steps.onSecond(
    Steps.serverHead('/', {
      status: 200,
      title: `${name} · ${headline}`,
      description: headline,
      robots: 'index, follow',
      canonical: '/',
      structuredData: { type: 'ProfilePage', name },
    }),
  ),
  Steps.fill(Steps.field('Search title'), searchTitle),
  Steps.tap(Steps.field('Name')),
  Steps.see(Steps.text('All changes saved')),
  Steps.onSecond(
    Steps.serverHead('/', {
      title: searchTitle,
      previewTitle: searchTitle,
      robots: 'index, follow',
    }),
  ),
  Steps.tap(Steps.field(inSearch)),
  Steps.see(Steps.text('Search engines are asked not to list this page.')),
  Steps.see(Steps.text('All changes saved')),
  Steps.onSecond(
    Steps.serverHead('/', { title: searchTitle, robots: 'noindex, nofollow', canonical: null }),
  ),
  Steps.onSecond(Steps.serverHead('/sitemap.xml', { status: 200, sitemapPages: 0 })),
  Steps.tap(Steps.field(inSearch)),
  Steps.gone(Steps.text('Search engines are asked not to list this page.')),
  Steps.see(Steps.text('All changes saved')),
  Steps.onSecond(Steps.serverHead('/', { robots: 'index, follow', canonical: '/' })),
  Steps.onSecond(Steps.serverHead('/sitemap.xml', { status: 200, sitemapPages: 1 })),
]);
