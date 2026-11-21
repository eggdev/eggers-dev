/**
 * public-page-open: A visitor opens the public page of an owner who has not written a profile yet.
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
 *
 * Driver: `mise exec -- bun run journey public-page-open`
 * Limits: it proves the page before the first edit. The `one-copy` journey proves the page with a profile.
 */
import { journey } from '@repo/journeys/testing/journey';
import { accessible, gone, heading, open, see, shot, webOnly } from '@repo/journeys/testing/steps';

export const publicPageOpen = journey('a visitor opens a public page that is not set up', [
  open('/'),
  see(heading('This page is not set up', 1)),
  gone(heading('Ask about', 2)),
  webOnly(accessible('public page'), 'axe reads a web page'),
  shot('public-page'),
]);
