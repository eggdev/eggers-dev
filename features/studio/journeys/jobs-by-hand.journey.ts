/**
 * jobs-by-hand: The owner adds two jobs by hand, applies for one and closes the other, tracks the application with its follow-up and a contact, sets a hard stop that makes a third job Skip with its reason before any model reads it, a second browser shows the same jobs, and no public response holds a job.
 * State: retained
 * Contract: Job, jobs/add-job, jobs/set-stage, jobs/delete-job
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
import * as Journey from '@repo/journeys/testing/journey';
import * as Steps from '@repo/journeys/testing/steps';

const saved = Steps.text('All changes saved');
const first = 'Staff Engineer, Maps';
const second = 'Platform Engineer';
const third = 'Routing Engineer';
const stopReason = 'This job is on-site in Paris, which is not one of your places.';
const contact = 'Kai Moreno';
const jobWords = [first, second, third, 'Quillby', 'Fernwick', contact, 'kai@quillby.example'];
const axe = 'axe reads a web page';
const oneDevice = 'a native run has one device';

export const jobsByHand = Journey.journey('the owner keeps jobs by hand, and no job is public', [
  Steps.open('/studio/profile'),
  Steps.fill(Steps.field('Name'), 'Avery Lindqvist'),
  Steps.tap(Steps.field('Headline')),
  Steps.see(saved),
  Steps.open('/studio/jobs'),
  Steps.see(Steps.text('No jobs yet')),
  Steps.webOnly(Steps.accessible('jobs empty'), axe),
  Steps.shot('jobs-empty'),
  Steps.open('/studio/jobs/add'),
  Steps.fill(Steps.field('Link to the posting'), 'https://careers.quillby.example/roles/7'),
  Steps.see(
    Steps.text(
      'The studio cannot read this link, so it keeps the fields you type and the link. It reads postings on Greenhouse, Lever or Ashby.',
    ),
  ),
  Steps.fill(Steps.field('Title'), first),
  Steps.fill(Steps.field('Company'), 'Quillby'),
  Steps.fill(Steps.field('Place'), 'Remote'),
  Steps.tap(Steps.button('Add job')),
  Steps.see(Steps.heading(first, 2)),
  // The header names the company; the page shows the title.
  Steps.see(Steps.heading('Quillby', 1)),
  Steps.choose(Steps.field('Stage'), 'Saved'),
  Steps.see(saved),
  Steps.choose(Steps.field('Stage'), 'Applied'),
  Steps.see(Steps.heading('Application', 2)),
  Steps.choose(Steps.field('How I applied'), 'Referral'),
  Steps.see(saved),
  Steps.fill(Steps.field('Follow up on'), '2026-01-05'),
  Steps.tap(Steps.field('Applied on')),
  Steps.see(Steps.text('Follow-up due')),
  Steps.tap(Steps.button('Add a contact')),
  Steps.fill(Steps.field('Contact name'), contact),
  Steps.fill(Steps.field('Contact email'), 'kai@quillby.example'),
  // Enter in a field of the form adds the contact.
  Steps.submit(Steps.field('Contact email')),
  Steps.see(Steps.text(contact)),
  Steps.see(Steps.text('Recruiter · Not contacted yet')),
  Steps.tap(Steps.button('Contacted today')),
  Steps.gone(Steps.text('Recruiter · Not contacted yet')),
  Steps.open('/studio/jobs'),
  Steps.see(Steps.text('Follow-up due')),
  Steps.see(Steps.text('1 follow-up due')),
  Steps.open('/studio/jobs/applications'),
  Steps.see(Steps.text('1 application tracked')),
  Steps.shot('job-applications'),
  Steps.tap(Steps.button(`Mark the follow-up of ${first} done`)),
  Steps.see(Steps.text('No follow-up is due. A job you move to Applied gets one a week later.')),
  Steps.open('/studio/jobs/add'),
  Steps.fill(Steps.field('Title'), second),
  Steps.fill(Steps.field('Company'), 'Fernwick'),
  Steps.tap(Steps.button('Add job')),
  Steps.see(Steps.heading(second, 2)),
  Steps.open('/studio/jobs'),
  Steps.choose(Steps.field(`Stage of ${second}`), 'Closed'),
  Steps.gone(Steps.text(second)),
  Steps.open('/studio/jobs?stage=closed'),
  Steps.see(Steps.text(second)),
  Steps.open('/studio/jobs/watching'),
  Steps.fill(Steps.field('Places to accept'), 'Oslo'),
  Steps.tap(Steps.field('Words that rule a title out')),
  Steps.see(saved),
  Steps.see(Steps.text('An on-site or hybrid job must be in one of your places: Oslo.')),
  Steps.tap(Steps.field('I need visa sponsorship')),
  Steps.see(saved),
  Steps.open('/studio/jobs/add'),
  Steps.fill(Steps.field('Title'), third),
  Steps.fill(Steps.field('Company'), 'Fernwick'),
  Steps.fill(Steps.field('Place'), 'Paris'),
  Steps.fill(
    Steps.field('Posting text'),
    'You keep our routing fast. This role is on-site in our Paris office.',
  ),
  Steps.tap(Steps.button('Add job')),
  Steps.see(Steps.heading(third, 2)),
  Steps.see(Steps.text('Skip · a hard stop rules this job out')),
  Steps.see(Steps.text(stopReason)),
  Steps.see(Steps.text('Change your hard stops')),
  Steps.see(Steps.button('Check again')),
  Steps.gone(Steps.text("The studio's model is not connected.")),
  Steps.shot('job-hard-stop'),
  Steps.open('/studio/jobs'),
  Steps.see(Steps.text('Skip · hard stop')),
  Steps.webOnly(Steps.onSecond(Steps.open('/studio/jobs?stage=applied')), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.text(first))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.open('/studio/jobs?stage=closed')), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.text(second))), oneDevice),
  Steps.serverText('/public/bank', { api: true, holds: [], lacks: jobWords }),
  Steps.serverText('/', { holds: ['Avery Lindqvist'], lacks: jobWords }),
  Steps.open('/studio/jobs'),
  Steps.tap(Steps.text(first)),
  Steps.tap(Steps.button('Delete job')),
  Steps.tap(Steps.button('Delete')),
  Steps.see(Steps.heading('Jobs', 1)),
  Steps.gone(Steps.text(first)),
]);
