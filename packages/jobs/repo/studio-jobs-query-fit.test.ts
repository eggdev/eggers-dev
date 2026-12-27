import { expect, test } from 'bun:test';

import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Fits from '@repo/jobs/repo/fits';
import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import * as Server from '@repo/jobs/runtime/server.server';
import * as SyncDb from '@repo/sync/service/database';
import * as TestDb from '@repo/sync/testing/database';
import { Effect } from 'effect';

const org = 'jobs-fit-rank-org';

test('fit sort ranks deep ratings above equal-scored quick ratings and exposes check counts', async () => {
  const now = 1_750_000_000_000;
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      yield* db.withTransaction(
        Effect.gen(function* () {
          for (const [id, depth, score, confidence, quals] of [
            ['a-quick-9', 'quick', 9, 91, '[]'],
            [
              'z-deep-9',
              'deep',
              9,
              0,
              JSON.stringify([
                { kind: 'required', text: 'TypeScript', status: 'found', factIds: ['f1'] },
              ]),
            ],
            [
              'm-quick-5',
              'quick',
              5,
              94,
              JSON.stringify([
                { kind: 'required', text: 'Datadog', status: 'missing', factIds: [] },
                { kind: 'preferred', text: 'Go', status: 'missing', factIds: [] },
              ]),
            ],
          ] as const) {
            yield* db.unsafe(
              `INSERT INTO jobs_jobs (organization_id, id, company, title, place, workplace, pay, source, stage, found_at, updated_at)
               VALUES (?, ?, 'Acme', ?, 'Remote', 'Remote', '', 'pull', 'Found', ?, ?)`,
              [org, id, id, now, now],
            );
            yield* db.unsafe(
              `INSERT INTO jobs_fits (organization_id, id, state, score, grade, recommendation, depth, confidence, qualifications, requested_at, rated_at)
               VALUES (?, ?, 'rated', ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                org,
                id,
                score,
                depth === 'deep' ? 'A' : '',
                depth === 'deep' ? 'Apply' : 'Maybe',
                depth,
                confidence,
                quals,
                now,
                now,
              ],
            );
          }
        }),
      );
      return yield* JobQuery.queryJobs(db, org, { limit: 10, sort: 'fit' });
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );
  expect(result.jobs.map((job) => job.id)).toEqual(['z-deep-9', 'a-quick-9', 'm-quick-5']);
  expect(result.jobs[1]?.fit).toMatchObject({
    depth: 'quick',
    confidence: 91,
    qualificationCount: 0,
    missingRequiredCount: 0,
  });
  expect(result.jobs[2]?.fit).toMatchObject({
    depth: 'quick',
    confidence: 94,
    qualificationCount: 2,
    missingRequiredCount: 1,
  });
});

test('older quick rows with empty or malformed qualifications JSON recover cleanly', async () => {
  const now = 1_750_000_000_000;
  const out = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      yield* db.withTransaction(
        Effect.gen(function* () {
          for (const [id, quals] of [
            ['legacy-empty-array', '[]'],
            ['legacy-empty-string', ''],
          ] as const) {
            yield* db.unsafe(
              `INSERT INTO jobs_jobs (organization_id, id, company, title, place, posting, workplace, pay, source, stage, found_at, updated_at)
               VALUES (?, ?, 'Acme', ?, 'Remote', 'Build web apps.', 'Remote', '', 'pull', 'Found', ?, ?)`,
              [org, id, id, now, now],
            );
            yield* db.unsafe(
              `INSERT INTO jobs_fits (organization_id, id, state, score, grade, recommendation, depth, confidence, qualifications, requested_at, rated_at)
               VALUES (?, ?, 'rated', 9, '', 'Apply', 'quick', 90, ?, ?, ?)`,
              [org, id, quals, now, now],
            );
          }
        }),
      );
      const queried = yield* JobQuery.queryJobs(db, org, { limit: 10, sort: 'fit' });
      const escalatable = yield* Fits.escalatableFoundJobs(db, org, new Date(now - 1000), 10);
      const row = yield* Fits.findFit(db, org, 'legacy-empty-array');
      return { queried, escalatable, row };
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );

  expect(out.queried.jobs).toHaveLength(2);
  for (const job of out.queried.jobs) {
    expect(job.fit?.qualificationCount).toBe(0);
    expect(job.fit?.missingRequiredCount).toBe(0);
  }
  expect(out.escalatable).toHaveLength(2);
  if (!out.row) {
    throw new Error('Expected legacy fit row');
  }
  const checked = FitChecks.checkedSummaryOf(out.row);
  expect(checked.qualificationChecks).toBe('none');
  expect(checked.basis).toEqual(['job-family']);
});
