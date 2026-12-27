/**
 * jobs-quality-filters: The owner narrows the jobs list with the quality filters, hidden by default, and clears them again.
 * State: retained
 * Contract: Job, jobs/add-job
 * Actor and platform: the dev actor in the studio, web
 * Entry: a cold deep link to `/studio/jobs`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: each run gets an organization of its own through the development identity. Delete `.data/` to drop them all.
 * Budget: 90 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Add a job in Austin, Texas and one remote in Canada | Both show in the list | text assertions |
 * | Open Jobs | The filter panel is hidden and the jobs are above the fold | `jobs-filters-collapsed` screenshots |
 * | Open Filters and tap "Remote in the US" | Only the Austin job shows, and the Canada job is gone | text assertions, `jobs-filters-open` screenshots |
 * | Tap "Any workplace" | Both jobs show again | text assertions |
 * | Tap "Last 24h" | The active "Posted: Last 24h" pill appears and recent jobs remain visible | text assertions |
 * | Open the City picker and pick the Austin place | Only the Austin job shows, with a removable "City" pill | text assertions |
 * | Tap the City pill | Both jobs show again | text assertions |
 * | Open Jobs with a salary minimum the jobs do not meet | The empty state offers "Clear filters" | text assertions |
 * | Tap "Clear filters" | Both jobs show again | text assertions |
 *
 * Failure condition: the workplace or city filter leaves a non-matching job visible, a pill does not clear its filter, or the empty state loses its "Clear filters" action.
 * Driver: `mise exec -- bun run journey jobs-quality-filters`
 * Evidence: the Playwright list output and the screenshots in `test-results/visual/`
 * Limits: salary, skill, role, and fit-score filtering are proven against the database by `packages/jobs/repo/studio-jobs-query-filters.test.ts`; this journey proves the live wiring, the hidable panel, and the pills in the browser.
 */
import * as Journey from '@repo/journeys/testing/journey';
import * as Steps from '@repo/journeys/testing/steps';

const austin = 'Backend Engineer';
const canada = 'Frontend Engineer';
const austinPlace = 'Remote, Austin, TX';

export const jobsQualityFilters = Journey.journey(
  'the owner narrows jobs with the quality filters and clears them again',
  [
    Steps.open('/studio/jobs'),
    Steps.open('/studio/jobs/add'),
    Steps.fill(Steps.field('Title'), austin),
    Steps.fill(Steps.field('Company'), 'Quillby'),
    Steps.fill(Steps.field('Place'), austinPlace),
    Steps.tap(Steps.button('Add job')),
    Steps.see(Steps.heading(austin, 1)),
    Steps.open('/studio/jobs'),
    Steps.see(Steps.text(austin)),
    Steps.shot('jobs-filters-collapsed'),
    Steps.tap(Steps.button('Filters')),
    Steps.shot('jobs-filters-open'),
    Steps.tap(Steps.text('Any city')),
    Steps.tap(Steps.option(austinPlace)),
    Steps.see(Steps.button(`City: ${austinPlace} ✕`)),
    Steps.tap(Steps.button(`City: ${austinPlace} ✕`)),
    Steps.see(Steps.text(austin)),
    Steps.open('/studio/jobs/add'),
    Steps.fill(Steps.field('Title'), canada),
    Steps.fill(Steps.field('Company'), 'Fernwick'),
    Steps.fill(Steps.field('Place'), 'Remote, Canada'),
    Steps.tap(Steps.button('Add job')),
    Steps.see(Steps.heading(canada, 1)),
    Steps.open('/studio/jobs'),
    Steps.see(Steps.text(austin)),
    Steps.see(Steps.text(canada)),
    Steps.tap(Steps.button('Filters')),
    Steps.tap(Steps.text('Remote in the US')),
    Steps.see(Steps.text(austin)),
    Steps.gone(Steps.text(canada)),
    Steps.tap(Steps.button('Any workplace')),
    Steps.see(Steps.text(austin)),
    Steps.see(Steps.text(canada)),
    Steps.tap(Steps.button('Last 24h')),
    Steps.see(Steps.button('Posted: Last 24h ✕')),
    Steps.see(Steps.text(austin)),
    Steps.see(Steps.text(canada)),
    Steps.tap(Steps.button('Posted: Last 24h ✕')),
    Steps.gone(Steps.button('Posted: Last 24h ✕')),
    Steps.open('/studio/jobs?payMin=100000'),
    Steps.see(Steps.text('No jobs match these filters')),
    Steps.see(Steps.button('Show all jobs')),
    Steps.tap(Steps.button('Show all jobs')),
    Steps.see(Steps.text(austin)),
    Steps.see(Steps.text(canada)),
  ],
);
