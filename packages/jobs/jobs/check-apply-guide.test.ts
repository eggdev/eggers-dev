import { expect, test } from 'bun:test';

import { testActor } from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { checkCompanyApplyServer } from '@repo/jobs/commands/check-company-apply.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import { checkApplyGuide } from '@repo/jobs/jobs/check-apply-guide';
import { rateJobs } from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { findApplyGuide } from '@repo/jobs/repo/apply-guides';
import { readStudioCompanies, readStudioJob } from '@repo/jobs/service/studio-jobs';
import { JobsTest, fakeBoards, fakeCareersPages } from '@repo/jobs/testing/jobs';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const org = testActor.organizationId;
let tick = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 21, 12, 0, tick++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, `apply-test:${tick++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: testActor }),
    );
  });
}

const jobs = [readPosting, rateJobs, checkApplyGuide];
const runJobs = runDueJobs<JobServicesOf<typeof jobs>>(jobs);

const careersHtml = `
<main>
  <a href="mailto:recruiting@nousresearch.com?subject=Software%20Engineer%2C%20Product">Apply</a>
  <a href="mailto:recruiting@nousresearch.com?subject=Software%20Engineer%2C%20General">Apply</a>
  <section>
    <h2>How to apply</h2>
    <p>Email recruiting@nousresearch.com with the role in the subject, your resume, cover letter, and portfolio.</p>
  </section>
</main>
`;

test('saving a job queues a per-company careers-page check once, caches it, and merges it into readStudioJob', async () => {
  const careers = fakeCareersPages();
  careers.answer('https://nousresearch.com/careers', careersHtml);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addJobServer, {
        id: 'j1',
        url: 'https://jobs.ashbyhq.com/nousresearch/role-1',
        read: false,
        company: 'Nous Research',
        title: 'Software Engineer, Product',
        place: 'Remote',
        posting: 'Build product surfaces.',
      });
      yield* act(addJobServer, {
        id: 'j2',
        url: 'https://jobs.ashbyhq.com/nousresearch/role-2',
        read: false,
        company: 'Nous Research',
        title: 'Software Engineer, General',
        place: 'Remote',
        posting: 'Span engineering teams.',
      });
      yield* act(setStageServer, { id: 'j1', stage: 'Saved' });
      yield* runJobs;
      // Saving a second job at the same company reuses the fresh cached guide without refetching.
      yield* act(setStageServer, { id: 'j2', stage: 'Saved' });
      yield* runJobs;
      const db = yield* Database;
      const detail1 = yield* readStudioJob(db, org, 'j1');
      const detail2 = yield* readStudioJob(db, org, 'j2');
      const cached = yield* findApplyGuide(db, org, 'Nous Research');
      // Force refresh fetches again.
      yield* act(checkCompanyApplyServer, { company: 'Nous Research', force: true });
      yield* runJobs;
      const companies = yield* readStudioCompanies(db, org);
      return {
        detail1,
        detail2,
        cached,
        companies,
        fetchCount: careers.reads.get('https://nousresearch.com/careers') ?? 0,
      };
    }).pipe(Effect.provide(JobsTest(fakeBoards(), undefined, undefined, undefined, careers))),
  );
  expect(result.fetchCount).toBe(2);
  expect(result.cached?.channel).toBe('email');
  expect(result.detail1?.applyGuide).toMatchObject({
    channel: 'email',
    email: 'recruiting@nousresearch.com',
    source: 'careers-page',
    overridesAts: true,
    mailtoHref: 'mailto:recruiting@nousresearch.com?subject=Software%20Engineer%2C%20Product',
  });
  expect(result.detail2?.applyGuide).toMatchObject({
    channel: 'email',
    email: 'recruiting@nousresearch.com',
    mailtoHref: 'mailto:recruiting@nousresearch.com?subject=Software%20Engineer%2C%20General',
  });
  expect(result.detail1?.applyGuide.artifacts).toEqual(
    expect.arrayContaining(['resume', 'cover-letter', 'portfolio', 'subject-line']),
  );
});

test('readStudioJob surfaces posting-level apply instructions even before any careers page check runs', async () => {
  const detail = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addJobServer, {
        id: 'j-inline',
        url: 'https://jobs.ashbyhq.com/example/role-9',
        read: false,
        company: 'Example AI',
        title: 'Data Engineer',
        place: 'Remote',
        posting:
          'Build pipelines.\n\nHOW TO APPLY\nEmail recruiting@example.ai with your resume, cover letter, and GitHub.',
      });
      return yield* readStudioJob(yield* Database, org, 'j-inline');
    }).pipe(Effect.provide(JobsTest())),
  );
  expect(detail?.applyGuide).toMatchObject({
    channel: 'email',
    email: 'recruiting@example.ai',
    source: 'posting',
    overridesAts: true,
    mailtoHref: 'mailto:recruiting@example.ai?subject=Data%20Engineer',
  });
});
