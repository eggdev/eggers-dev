import { expect, test } from 'bun:test';

import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import * as Server from '@repo/jobs/runtime/server.server';
import * as SyncDb from '@repo/sync/service/database';
import * as TestDb from '@repo/sync/testing/database';
import { Effect } from 'effect';

const org = 'jobs-quality-filter-org';

function ids(page: { jobs: ReadonlyArray<{ id: string }> }) {
  return page.jobs.map((job) => job.id);
}

test('quality filters narrow jobs by place, workplace, role, skill, salary and fit score', async () => {
  const seeds = [
    {
      id: 'ny-remote',
      title: 'Backend Engineer',
      place: 'New York, NY',
      workplace: 'Remote',
      pay: '120,000–150,000 USD a year',
      score: 8,
      techs: [{ key: 'typescript', name: 'TypeScript', count: 1, projectIds: [] }],
    },
    {
      id: 'tx-remote',
      title: 'Backend Engineer',
      place: 'Austin, TX',
      workplace: 'Remote',
      pay: '110,000–130,000 USD a year',
      score: 5,
      techs: [{ key: 'rust', name: 'Rust', count: 1, projectIds: [] }],
    },
    {
      id: 'mn-austin',
      title: 'Frontend Engineer',
      place: 'Austin, MN',
      workplace: 'On-site',
      pay: '',
      score: 0,
      techs: [],
    },
    {
      id: 'london',
      title: 'Backend Engineer',
      place: 'London, UK',
      workplace: 'Remote',
      pay: '€80K – €100K',
      score: 9,
      techs: [],
    },
    {
      id: 'remote-us',
      title: 'Platform Engineer',
      place: 'Remote, US',
      workplace: 'Remote',
      pay: '140,000 USD per year',
      score: 7,
      techs: [{ key: 'typescript', name: 'TypeScript', count: 2, projectIds: [] }],
    },
    {
      id: 'sf',
      title: 'Backend Engineer',
      place: 'San Francisco, CA',
      workplace: 'Hybrid',
      pay: '90,000–100,000 USD a year',
      score: 3,
      techs: [],
    },
  ];
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      yield* db.withTransaction(
        Effect.gen(function* () {
          for (const [index, seed] of seeds.entries()) {
            const t = 1_700_000_000_000 + index * 1000;
            yield* db.unsafe(
              `INSERT INTO jobs_jobs (organization_id, id, company, title, place, workplace, pay, source, stage, found_at, updated_at)
               VALUES (?, ?, 'Acme', ?, ?, ?, ?, 'pull', 'Found', ?, ?)`,
              [org, seed.id, seed.title, seed.place, seed.workplace, seed.pay, t, t],
            );
            if (seed.score > 0) {
              yield* db.unsafe(
                `INSERT INTO jobs_fits (organization_id, id, state, score, grade, recommendation, depth, requested_at, rated_at, technologies)
                 VALUES (?, ?, 'rated', ?, 'A', 'Apply', 'deep', ?, ?, ?)`,
                [org, seed.id, seed.score, t, t, JSON.stringify(seed.techs)],
              );
            }
          }
        }),
      );
      const query = (extra: globalThis.Record<string, unknown>) =>
        JobQuery.queryJobs(db, org, { limit: 25, sort: 'newest', ...extra });
      return {
        nyc: ids(yield* query({ place: 'NYC' })),
        austinTx: ids(yield* query({ place: 'Austin, TX' })),
        austin: ids(yield* query({ place: 'Austin' })),
        remoteUs: ids(yield* query({ workplace: 'remote-us' })),
        remote: ids(yield* query({ workplace: 'Remote' })),
        backend: ids(yield* query({ role: 'Backend' })),
        typescript: ids(yield* query({ skill: 'TypeScript' })),
        payMin: ids(yield* query({ payMin: 140_000 })),
        payMax: ids(yield* query({ payMax: 130_000 })),
        scoreMin: ids(yield* query({ scoreMin: 7 })),
        scoreRange: ids(yield* query({ scoreMin: 6, scoreMax: 8 })),
        combined: ids(yield* query({ workplace: 'remote-us', role: 'Backend', scoreMin: 7 })),
      };
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );

  expect(result.nyc).toEqual(['ny-remote']);
  expect(result.austinTx).toEqual(['tx-remote']);
  expect(result.austin).toEqual(['tx-remote']);
  expect(result.remoteUs).toEqual(['remote-us', 'tx-remote', 'ny-remote']);
  expect(result.remote).toEqual(['remote-us', 'london', 'tx-remote', 'ny-remote']);
  expect(result.backend).toEqual(['sf', 'london', 'tx-remote', 'ny-remote']);
  expect(result.typescript).toEqual(['remote-us', 'ny-remote']);
  expect(result.payMin).toEqual(['remote-us', 'ny-remote']);
  expect(result.payMax).toEqual(['sf', 'tx-remote']);
  expect(result.scoreMin).toEqual(['remote-us', 'london', 'ny-remote']);
  expect(result.scoreRange).toEqual(['remote-us', 'ny-remote']);
  expect(result.combined).toEqual(['ny-remote']);
});
