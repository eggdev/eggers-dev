/**
 * studio-open: The owner opens the studio, reads Home, and opens Jobs.
 * State: draft. The places read the sample source of a development build, until each feature reads real information.
 * Contract: docs/design/proposals/app-shell.md#spec
 * Actor and platform: the dev actor, web and native
 * Entry: the `/studio` route, until a button or link calls the gate
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: it writes nothing
 * Budget: 30 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open the studio | Home shows its heading and the Home chat, and axe finds no violation | heading assertion, axe check, `studio-home` screenshots |
 * | Open Jobs | Jobs shows its heading and its stages, and axe finds no violation | heading assertion, axe check, `studio-jobs` screenshots |
 *
 * Driver: `mise exec -- bun run journey studio-open`
 * Limits: it proves that the shell and two places render. It does not prove the stacks, the scroll memory or the chat.
 */
import { journey } from '@repo/journeys/testing/journey';
import { accessible, heading, open, see, shot, text, webOnly } from '@repo/journeys/testing/steps';

const axe = 'axe reads a web page';

export const studioOpen = journey('the owner opens the studio and its jobs', [
  open('/studio'),
  see(heading('Home', 1)),
  webOnly(accessible('studio home'), axe),
  shot('studio-home'),
  open('/studio/jobs'),
  see(heading('Jobs', 1)),
  see(text('All')),
  webOnly(accessible('studio jobs'), axe),
  shot('studio-jobs'),
]);
