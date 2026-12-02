/**
 * jobs-by-hand: The owner adds two jobs by hand, saves one and closes the other, a second browser shows the same jobs, and no public response holds a job.
 * State: retained
 * Contract: docs/contributing/architecture/owner-reviews-jobs.md
 * Actor and platform: the dev actor in the studio, then the same owner in a second browser context, and the public reads of `/` and `GET /public/bank` with no session, web
 * Entry: a cold deep link to `/studio/jobs`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: each run gets an organization of its own through the development identity. Delete `.data/` to drop them all.
 * Budget: 90 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open Jobs with no job | The empty state points to watching and to "Add a job", and axe finds no violation | text assertion, axe check, `jobs-empty` screenshots |
 * | Paste a link the studio cannot read, type the fields and add the job | The form says it keeps the typed fields, and the job opens with the company in its header | text and heading assertions |
 * | Set the stage to Saved on the job | The status line says "All changes saved", and the job shows under Saved | text assertions |
 * | Add a second job and close it from the list | It shows under Closed and not under All | text assertions |
 * | Open Jobs in a second browser context | Both jobs show at their stages, so they came from the server | text assertions |
 * | Read `/` and `GET /public/bank` | Neither holds a title or a company of a job | `serverText` assertions |
 * | Delete the saved job | It is gone from the list | text assertion |
 *
 * Failure condition: the second browser misses a job or its stage, or a public response holds a job.
 * Driver: `mise exec -- bun run journey jobs-by-hand`
 * Evidence: the Playwright list output, the screenshots in `test-results/visual/`, and a trace and the axe report in `test-results/journeys/` on failure
 * Limits: a journey cannot serve a job board, so the daily pull, a second pull that keeps a closed job closed and adds no copy, and the failure states of a board are proven by `packages/jobs/jobs/pull-boards.test.ts` and `apps/api/src/job-pull.test.ts`, with invented boards.
 */
import { journey } from '@repo/journeys/testing/journey';
import {
  accessible,
  button,
  choose,
  field,
  fill,
  gone,
  heading,
  onSecond,
  open,
  see,
  serverText,
  shot,
  tap,
  text,
  webOnly,
} from '@repo/journeys/testing/steps';

const saved = text('All changes saved');
const first = 'Staff Engineer, Maps';
const second = 'Platform Engineer';
const jobWords = [first, second, 'Quillby', 'Fernwick'];
const axe = 'axe reads a web page';
const oneDevice = 'a native run has one device';

export const jobsByHand = journey('the owner keeps jobs by hand, and no job is public', [
  open('/studio/profile'),
  fill(field('Name'), 'Avery Lindqvist'),
  tap(field('Headline')),
  see(saved),
  open('/studio/jobs'),
  see(text('No jobs yet')),
  webOnly(accessible('jobs empty'), axe),
  shot('jobs-empty'),
  open('/studio/jobs/add'),
  fill(field('Link to the posting'), 'https://careers.quillby.example/roles/7'),
  see(
    text(
      'The studio cannot read this link, so it keeps the fields you type and the link. It reads postings on Greenhouse, Lever or Ashby.',
    ),
  ),
  fill(field('Title'), first),
  fill(field('Company'), 'Quillby'),
  fill(field('Place'), 'Remote'),
  tap(button('Add job')),
  see(heading(first, 2)),
  // The header names the company; the page shows the title.
  see(heading('Quillby', 1)),
  choose(field('Stage'), 'Saved'),
  see(saved),
  open('/studio/jobs/add'),
  fill(field('Title'), second),
  fill(field('Company'), 'Fernwick'),
  tap(button('Add job')),
  see(heading(second, 2)),
  open('/studio/jobs'),
  choose(field(`Stage of ${second}`), 'Closed'),
  gone(text(second)),
  open('/studio/jobs?stage=closed'),
  see(text(second)),
  webOnly(onSecond(open('/studio/jobs?stage=saved')), oneDevice),
  webOnly(onSecond(see(text(first))), oneDevice),
  webOnly(onSecond(open('/studio/jobs?stage=closed')), oneDevice),
  webOnly(onSecond(see(text(second))), oneDevice),
  serverText('/public/bank', { api: true, holds: [], lacks: jobWords }),
  serverText('/', { holds: ['Avery Lindqvist'], lacks: jobWords }),
  open('/studio/jobs'),
  tap(text(first)),
  tap(button('Delete job')),
  tap(button('Delete')),
  see(heading('Jobs', 1)),
  gone(text(first)),
]);
