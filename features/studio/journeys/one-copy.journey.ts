/**
 * one-copy: The owner types a name and a headline in the studio, and a visitor's next load of the public page shows both, with no publish step.
 * State: retained
 * Contract: docs/contributing/architecture/owner-edits-profile.md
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
import { journey } from '@repo/journeys/testing/journey';
import {
  accessible,
  field,
  fill,
  gone,
  heading,
  onSecond,
  open,
  see,
  serverHead,
  shot,
  tap,
  text,
  webOnly,
} from '@repo/journeys/testing/steps';

const name = 'Avery Lindqvist';
const headline = 'Data engineer who keeps pipelines quiet';
const searchTitle = 'Avery Lindqvist, data engineer in Oslo';
const inSearch = 'Show this page in search engines';

const axe = 'axe reads a web page';
const oneDevice = 'a native run has one device';

export const oneCopy = journey('a profile edit in the studio shows on the public page', [
  open('/studio/profile'),
  see(heading('Profile', 1)),
  see(text('Changes save as you type.')),
  webOnly(accessible('profile open'), axe),
  shot('profile-open'),
  fill(field('Name'), name),
  fill(field('Headline'), headline),
  // Leaving the field saves it at once, without the pause after typing.
  tap(field('Name')),
  see(text('All changes saved')),
  webOnly(onSecond(open('/')), oneDevice),
  webOnly(onSecond(see(heading(name, 1))), oneDevice),
  webOnly(onSecond(see(text(headline))), oneDevice),
  webOnly(onSecond(accessible('public page with the profile')), oneDevice),
  // The profile has no pitch, so the headline describes the page.
  onSecond(
    serverHead('/', {
      status: 200,
      title: `${name} · ${headline}`,
      description: headline,
      robots: 'index, follow',
      canonical: '/',
      structuredData: { type: 'ProfilePage', name },
    }),
  ),
  fill(field('Search title'), searchTitle),
  tap(field('Name')),
  see(text('All changes saved')),
  onSecond(
    serverHead('/', { title: searchTitle, previewTitle: searchTitle, robots: 'index, follow' }),
  ),
  tap(field(inSearch)),
  see(text('Search engines are asked not to list this page.')),
  see(text('All changes saved')),
  onSecond(serverHead('/', { title: searchTitle, robots: 'noindex, nofollow', canonical: null })),
  onSecond(serverHead('/sitemap.xml', { status: 200, sitemapPages: 0 })),
  tap(field(inSearch)),
  gone(text('Search engines are asked not to list this page.')),
  see(text('All changes saved')),
  onSecond(serverHead('/', { robots: 'index, follow', canonical: '/' })),
  onSecond(serverHead('/sitemap.xml', { status: 200, sitemapPages: 1 })),
]);
