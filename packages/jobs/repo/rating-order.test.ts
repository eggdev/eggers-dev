import { expect, test } from 'bun:test';

import { ratingOrder, titleMatchOf, unratedFoundJobs } from '@repo/jobs/repo/fits';
import { jobChange, saveJob, unappliedJob } from '@repo/jobs/repo/jobs';
import type { JobRow } from '@repo/jobs/repo/schema';
import { org, prefer } from '@repo/jobs/testing/discovery';
import { JobsTest } from '@repo/jobs/testing/jobs';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

const day = 24 * 60 * 60 * 1000;
const base = Date.UTC(2026, 11, 1, 12);

function job(id: string, source: string, title: string, postedDaysAgo: number | null): JobRow {
  const at = new Date(base);
  return {
    ...unappliedJob,
    id,
    organizationId: org,
    company: 'Quillfeather',
    title,
    place: 'Oslo',
    posting: 'Build things.',
    url: '',
    source,
    postingKey: `${source}:${id}`,
    companyId: '',
    stage: 'Found',
    listed: true,
    readState: 'done',
    readProblem: '',
    foundAt: at,
    updatedAt: at,
    postedAt: postedDaysAgo === null ? null : new Date(base - postedDaysAgo * day),
  };
}

test('a title that holds more of the title words matches better, a phrase counting its words', () => {
  const words = ['senior frontend', 'react'];
  expect(titleMatchOf('Senior Frontend Engineer (React)', words)).toBe(3);
  expect(titleMatchOf('Frontend Engineer', words)).toBe(0);
});

test('the queue rates the freshest day first, then the best title match, then the newest', () => {
  const words = ['senior frontend', 'react'];
  const order = ratingOrder(
    [
      job('old-best', 'catalog', 'Senior Frontend Engineer, React', 5),
      job('fresh-plain', 'hn', 'Frontend Engineer', 0.1),
      job('fresh-best', 'x', 'Senior Frontend Engineer, React', 0.2),
      job('unknown-age', 'pull', 'Senior Frontend Engineer', null),
    ],
    words,
  ).map((item) => item.id);
  // A job with no time of its own counts from when it was found, today here.
  expect(order).toEqual(['fresh-best', 'unknown-age', 'fresh-plain', 'old-best']);
});

test('the jobs of the pull, the catalog, Hacker News and X go to the queue; a link or a typed job does not', async () => {
  const ids = await Effect.runPromise(
    Effect.gen(function* () {
      yield* prefer({ titleWords: ['senior frontend'] });
      const db = yield* Database;
      for (const row of [
        job('a', 'catalog', 'Senior Frontend Engineer', 1),
        job('b', 'hn', 'Frontend Engineer', 0),
        job('c', 'x', 'Senior Frontend Engineer', 0),
        job('d', 'pull', 'Engineer', 2),
        job('e', 'link', 'Senior Frontend Engineer', 0),
        job('f', 'typed', 'Senior Frontend Engineer', 0),
      ]) {
        jobChange(yield* saveJob(db, row));
      }
      return yield* unratedFoundJobs(db, org, new Date(base - day), 10);
    }).pipe(Effect.provide(JobsTest())),
  );
  expect(ids).toEqual(['c', 'b', 'a', 'd']);
});
