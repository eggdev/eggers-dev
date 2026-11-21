/**
 * public-page-open: A visitor opens the public page and reads the profile.
 * State: draft. The page reads the sample owner of a development build, until the profile feature reads the real profile.
 * Contract: docs/design/proposals/app-shell.md#spec
 * Actor and platform: a visitor with no session, web
 * Entry: the `/` route
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: it writes nothing
 * Budget: 30 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open the public page | The page shows the owner's name and the public chat, and axe finds no violation | heading assertions, axe check, `public-page` screenshots |
 *
 * Driver: `mise exec -- bun run journey public-page-open`
 * Limits: it proves that the page renders. It does not ask the public chat a question.
 */
import { journey } from '@repo/journeys/testing/journey';
import { accessible, heading, open, see, shot, webOnly } from '@repo/journeys/testing/steps';

export const publicPageOpen = journey('a visitor opens the public page', [
  open('/'),
  see(heading('Robin Vale', 1)),
  see(heading('Ask about Robin’s work')),
  webOnly(accessible('public page'), 'axe reads a web page'),
  shot('public-page'),
]);
