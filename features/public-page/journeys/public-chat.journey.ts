/**
 * public-chat: An owner with a profile and no model key, and a visitor whose public page shows the profile and no chat that cannot answer.
 * State: retained
 * Contract: docs/contributing/architecture/visitor-asks-a-question.md
 * Actor and platform: the dev actor in the studio, then a visitor in a second browser context with no session, web
 * Entry: a cold deep link to `/studio/profile`, then `/` on the second device
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`, which turns the model off with `MODEL_PROVIDER=off`
 * Isolation and cleanup: each run gets an organization of its own through the development identity. Delete `.data/` to drop them all.
 * Budget: 45 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Give the profile a name | The status line says "All changes saved" | text assertion |
 * | A visitor opens the public page | It shows the name, and no chat heading and no chat input | heading assertions, axe check |
 * | Read `GET /public/chat/status` of the API | It says that the chat is not connected | `serverText` assertion |
 *
 * Failure condition: the public page shows a chat while the model has no key.
 * Driver: `mise exec -- bun run journey public-chat`
 * Evidence: the Playwright list output, and a trace in `test-results/journeys/` on failure
 * Limits: the journeys run with the model off, so this proves the hidden chat. The answers, the limits and that nothing private reaches the prompt are proven by the tests of `packages/chat/runtime/`. The stream in the browser is proven by `apps/app/lib/public-page/ask-public-chat.test.ts`.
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
  serverText,
  tap,
  text,
  webOnly,
} from '@repo/journeys/testing/steps';

const name = 'Avery Lindqvist';
const oneDevice = 'a native run has one device';

export const publicChat = journey('a public page shows no chat while the model has no key', [
  open('/studio/profile'),
  fill(field('Name'), name),
  tap(field('Headline')),
  see(text('All changes saved')),
  webOnly(onSecond(open('/')), oneDevice),
  webOnly(onSecond(see(heading(name, 1))), oneDevice),
  webOnly(onSecond(gone(heading('Ask about Avery’s work', 2))), oneDevice),
  webOnly(onSecond(gone(field('Ask about Avery’s work'))), oneDevice),
  webOnly(onSecond(accessible('public page with no chat')), 'axe reads a web page'),
  serverText('/public/chat/status', { api: true, holds: ['"connected":false'], lacks: ['true'] }),
]);
