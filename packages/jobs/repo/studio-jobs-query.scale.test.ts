import { expect, test } from 'bun:test';

import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import * as Server from '@repo/jobs/runtime/server.server';
import * as SyncDb from '@repo/sync/service/database';
import * as TestDb from '@repo/sync/testing/database';
import { Effect } from 'effect';

const org = 'scale-org';
const totalJobs = 2500;
const stageRotation = ['Found', 'Saved', 'Applied', 'Interviewing', 'Offer', 'Closed'] as const;

test('2,500 jobs paginate with cursors, search via FTS5, and count accurately under 200 ms', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);

      yield* db.withTransaction(
        Effect.gen(function* () {
          for (let i = 0; i < totalJobs; i++) {
            const id = `job-${String(i).padStart(4, '0')}`;
            const stage = stageRotation[i % stageRotation.length] ?? 'Found';
            const company = i % 50 === 0 ? 'Quillfeather Systems' : `Company ${i % 100}`;
            const title =
              i % 125 === 0 ? 'Principal Distributed Systems Engineer' : `Software Engineer ${i}`;
            const foundAt = 1_700_000_000_000 + i * 1000;
            yield* db.unsafe(
              `INSERT INTO jobs_jobs (organization_id, id, company, title, place, source, stage, found_at, updated_at, company_id)
               VALUES (?, ?, ?, ?, ?, 'pull', ?, ?, ?, ?)`,
              [org, id, company, title, 'Remote', stage, foundAt, foundAt, `comp-${i % 100}`],
            );
            if (i % 10 === 0) {
              yield* db.unsafe(
                `INSERT INTO jobs_fits (organization_id, id, state, score, grade, recommendation, depth, requested_at, rated_at)
                 VALUES (?, ?, 'rated', ?, 'A', 'Apply', 'deep', ?, ?)`,
                [org, id, 6 + (i % 5), foundAt, foundAt],
              );
            }
            if (i % 25 === 0) {
              yield* db.unsafe(
                `INSERT INTO jobs_contacts (organization_id, id, job_id, name, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [org, `contact-${i}`, id, `Recruiter ${i}`, foundAt, foundAt],
              );
            }
          }
        }),
      );

      const startPage1 = performance.now();
      const page1 = yield* JobQuery.queryJobs(db, org, { limit: 25, sort: 'newest' });
      const page1Ms = performance.now() - startPage1;

      const page2 = yield* JobQuery.queryJobs(db, org, {
        limit: 25,
        sort: 'newest',
        cursor: page1.nextCursor ?? undefined,
      });
      const page3 = yield* JobQuery.queryJobs(db, org, {
        limit: 25,
        sort: 'newest',
        cursor: page2.nextCursor ?? undefined,
      });

      const startSearch = performance.now();
      const search = yield* JobQuery.queryJobs(db, org, {
        limit: 25,
        sort: 'newest',
        q: 'Distributed',
      });
      const searchMs = performance.now() - startSearch;

      return { page1, page2, page3, search, page1Ms, searchMs };
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );

  expect(result.page1.total).toBe(totalJobs);
  expect(result.page1.jobs).toHaveLength(25);
  expect(result.page2.jobs).toHaveLength(25);
  expect(result.page3.jobs).toHaveLength(25);
  expect(result.page1.nextCursor).toBeTruthy();
  expect(result.page2.nextCursor).toBeTruthy();

  const seenIds = [
    ...result.page1.jobs.map((job) => job.id),
    ...result.page2.jobs.map((job) => job.id),
    ...result.page3.jobs.map((job) => job.id),
  ];
  expect(new Set(seenIds).size).toBe(75);
  expect(result.page1.jobs[0]?.id).toBe('job-2499');
  expect(result.page1.stageCounts.Found).toBe(Math.ceil(totalJobs / stageRotation.length));
  expect(result.page1.stageCounts.Closed).toBe(Math.floor(totalJobs / stageRotation.length));
  expect(result.search.total).toBe(totalJobs / 125);
  expect(result.search.jobs).toHaveLength(totalJobs / 125);
  expect(result.page1Ms).toBeLessThan(200);
  expect(result.searchMs).toBeLessThan(200);
});
