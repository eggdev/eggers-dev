/**
 * private-stays-private: The owner marks a fact "Private", then its project, and no public response holds what is private.
 * State: retained
 * Contract: docs/contributing/architecture/owner-keeps-the-bank.md
 * Actor and platform: the dev actor in the studio, and the public reads of `/` and `GET /public/bank` with no session, web
 * Entry: a cold deep link to `/studio/profile`, then `/studio/bank`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: each run gets an organization of its own through the development identity, and both public reads read that organization. Delete `.data/` to drop them all.
 * Budget: 60 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Give the profile a name | The status line says "All changes saved", so `/` shows a page | text assertion |
 * | Add a role, a project and two facts | The status line says "All changes saved" | text assertions |
 * | Mark the second fact private | `GET /public/bank` holds the first fact and never the second, and the server HTML of `/` never holds the second | `serverText` assertions |
 * | Mark the project private | Neither fact and not the project are in either response, and the role still is | `serverText` assertions |
 *
 * Failure condition: a response with no session holds a fact after the studio said "All changes saved" for its "Private" mark.
 * Driver: `mise exec -- bun run journey private-stays-private`
 * Evidence: the Playwright list output, and a trace in `test-results/journeys/` on failure
 * Limits: the server HTML of `/` holds no fact in any build: the page reads the bank only for the names in its suggested questions, and only while the public chat answers. So the API read proves the rule for facts. A private role is proven by the unit tests of `publicBankOf` in `packages/bank/contract/public.test.ts`. The public chat reads the bank on the server of the API; `packages/chat/runtime/routes.server.test.ts` proves that no private role, project or fact reaches its prompt.
 */
import { journey } from '@repo/journeys/testing/journey';
import {
  button,
  field,
  fill,
  open,
  see,
  serverText,
  settled,
  submit,
  tap,
  text,
  webOnly,
} from '@repo/journeys/testing/steps';

const employer = 'Quillfeather Systems';
const project = 'Moving card payments onto a queue';
const publicFact = 'Failed payments fell from 4% to 0.6% in the first quarter.';
const privateFact = 'Cut the pages to the on-call engineer from 30 a month to 4.';
const saved = text('All changes saved');
const savedOrder = 'The web editor numbers rows by creation time, which the server confirms.';

export const privateStaysPrivate = journey('nothing marked private reaches a public response', [
  open('/studio/profile'),
  fill(field('Name'), 'Avery Lindqvist'),
  tap(field('Headline')),
  see(saved),
  open('/studio/bank'),
  see(text('Your knowledge bank is empty')),
  tap(button('Add your first role')),
  fill(field('Employer'), employer),
  fill(field('Title'), 'Staff engineer'),
  tap(field('Employer')),
  see(saved),
  tap(button('Add a project')),
  fill(field('Name'), project),
  tap(button('Add a fact')),
  fill(field('Fact 1'), publicFact),
  // Confirm the first row before Enter inserts another one. An acknowledgment
  // can change the order while a numbered field is being filled.
  serverText('/public/bank', { api: true, holds: [project, publicFact] }),
  submit(field('Fact 1')),
  see(field('Fact 2')),
  webOnly(settled(), savedOrder),
  fill(field('Fact 2'), privateFact),
  tap(field('Name')),
  see(saved),
  // Prove both writes before testing which one disappears from the public read.
  serverText('/public/bank', { api: true, holds: [publicFact, privateFact] }),
  tap(button('Keep fact 2 private')),
  see(saved),
  serverText('/public/bank', { api: true, holds: [project, publicFact], lacks: [privateFact] }),
  serverText('/', { lacks: [privateFact] }),
  tap(field('Private')),
  see(saved),
  serverText('/public/bank', {
    api: true,
    holds: [employer],
    lacks: [project, publicFact, privateFact],
  }),
  serverText('/', { lacks: [project, publicFact, privateFact] }),
]);
