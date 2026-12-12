/**
 * jobs-by-hand: The owner adds two jobs by hand, applies for one and closes the other, tracks the application with its follow-up and a contact, sets a hard stop that makes a third job Skip with its reason before any model reads it, a second browser shows the same jobs, and no public response holds a job.
 * State: retained
 * Contract: docs/contributing/architecture/owner-reviews-jobs.md
 * Actor and platform: the dev actor in the studio, then the same owner in a second browser context, and the public reads of `/` and `GET /public/bank` with no session, web
 * Entry: a cold deep link to `/studio/jobs`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: each run gets an organization of its own through the development identity. Delete `.data/` to drop them all.
 * Budget: 120 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open Jobs with no job | The empty state points to watching and to "Add a job", and axe finds no violation | text assertion, axe check, `jobs-empty` screenshots |
 * | Paste a link the studio cannot read, type the fields and add the job | The form says it keeps the typed fields, and the job opens with the company in its header | text and heading assertions |
 * | Set the stage to Saved on the job | The status line says "All changes saved" | text assertions |
 * | Set the stage to Applied, and "How I applied" to Referral | The Application section shows, and the status line says "All changes saved" | text assertions |
 * | Move the follow-up to a day that has passed | The job says the follow-up is due, and the list marks it "Follow-up due" with "1 follow-up due" | text assertions |
 * | Add a contact with Enter in its email | The contact shows with "Not contacted yet", and "Contacted today" marks it | text assertions |
 * | Open Applications | It counts 1 application, lists the due follow-up, and "Mark done" clears it | text assertions, `job-applications` screenshots |
 * | Add a second job and close it from the list | It shows under Closed and not under All | text assertions |
 * | On Watching, type Oslo as the place to accept and turn on "I need visa sponsorship" | The status line says "All changes saved", and the hard stops name Oslo as the place an on-site job must be in | text assertions |
 * | Add a third job, on-site in Paris | It shows "Skip · a hard stop rules this job out" with the reason and both actions, without a score or model state. Resume stays in place as the actions load. | text and button assertions, layout shift budget, `job-hard-stop` screenshots |
 * | Open Jobs | The row of the third job says "Skip · hard stop" | text assertion |
 * | Open Jobs in a second browser context | Both jobs show at their stages, so they came from the server | text assertions |
 * | Read `/` and `GET /public/bank` | Neither holds a title, a company or a contact of a job | `serverText` assertions |
 * | Delete the applied job | It is gone from the list | text assertion |
 *
 * Failure condition: the second browser misses a job or its stage, the follow-up is not marked due, a contact does not show, the job on-site in Paris shows a score or a model state instead of Skip with its reason, or a public response holds a job or a contact.
 * Driver: `mise exec -- bun run journey jobs-by-hand`
 * Evidence: the Playwright list output, the screenshots in `test-results/visual/`, and a trace and the axe report in `test-results/journeys/` on failure
 * Limits: a journey cannot serve a job board, so the hourly pull, a second pull that keeps a closed job closed and adds no copy, and the failure states of a board are proven by `packages/jobs/jobs/pull-boards.test.ts` and `apps/api/src/job-pull.test.ts`, with invented boards. The posting times and details of each board, and the cap on ratings, are proven by `packages/jobs/jobs/pull-details.test.ts` and `packages/jobs/jobs/rate-cap.test.ts`. That a hard stop makes no model call is proven with a scripted model by `packages/jobs/jobs/fit-checks.test.ts`, and each rule and its silence by `packages/jobs/service/hard-stops.test.ts`; the dev servers run with the model off by default.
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
  submit,
  tap,
  text,
  webOnly,
} from '@repo/journeys/testing/steps';

const saved = text('All changes saved');
const first = 'Staff Engineer, Maps';
const second = 'Platform Engineer';
const third = 'Routing Engineer';
const stopReason = 'This job is on-site in Paris, which is not one of your places.';
const contact = 'Kai Moreno';
const jobWords = [first, second, third, 'Quillby', 'Fernwick', contact, 'kai@quillby.example'];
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
  choose(field('Stage'), 'Applied'),
  see(heading('Application', 2)),
  choose(field('How I applied'), 'Referral'),
  see(saved),
  fill(field('Follow up on'), '2026-01-05'),
  tap(field('Applied on')),
  see(text('Follow-up due')),
  tap(button('Add a contact')),
  fill(field('Contact name'), contact),
  fill(field('Contact email'), 'kai@quillby.example'),
  // Enter in a field of the form adds the contact.
  submit(field('Contact email')),
  see(text(contact)),
  see(text('Recruiter · Not contacted yet')),
  tap(button('Contacted today')),
  gone(text('Recruiter · Not contacted yet')),
  open('/studio/jobs'),
  see(text('Follow-up due')),
  see(text('1 follow-up due')),
  open('/studio/jobs/applications'),
  see(text('1 application tracked')),
  shot('job-applications'),
  tap(button(`Mark the follow-up of ${first} done`)),
  see(text('No follow-up is due. A job you move to Applied gets one a week later.')),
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
  open('/studio/jobs/watching'),
  fill(field('Places to accept'), 'Oslo'),
  tap(field('Words that rule a title out')),
  see(saved),
  see(text('An on-site or hybrid job must be in one of your places: Oslo.')),
  tap(field('I need visa sponsorship')),
  see(saved),
  open('/studio/jobs/add'),
  fill(field('Title'), third),
  fill(field('Company'), 'Fernwick'),
  fill(field('Place'), 'Paris'),
  fill(
    field('Posting text'),
    'You keep our routing fast. This role is on-site in our Paris office.',
  ),
  tap(button('Add job')),
  see(heading(third, 2)),
  see(text('Skip · a hard stop rules this job out')),
  see(text(stopReason)),
  see(text('Change your hard stops')),
  see(button('Check again')),
  gone(text("The studio's model is not connected.")),
  shot('job-hard-stop'),
  open('/studio/jobs'),
  see(text('Skip · hard stop')),
  webOnly(onSecond(open('/studio/jobs?stage=applied')), oneDevice),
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
