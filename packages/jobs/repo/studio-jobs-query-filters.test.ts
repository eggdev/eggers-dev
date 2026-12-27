import { expect, test } from 'bun:test';

import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import * as Server from '@repo/jobs/runtime/server.server';
import * as Clocks from '@repo/jobs/testing/clocks';
import * as SyncDb from '@repo/sync/service/database';
import * as TestDb from '@repo/sync/testing/database';
import { Clock, Effect } from 'effect';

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
    {
      id: 'remote-ca',
      title: 'Backend Engineer',
      place: 'Remote, Canada',
      workplace: 'Remote',
      pay: '',
      score: 9,
      techs: [],
    },
    {
      id: 'remote-india',
      title: 'Backend Engineer',
      place: 'Remote, India',
      workplace: 'Remote',
      pay: '',
      score: 9,
      techs: [],
    },
    {
      id: 'us-remote-form',
      title: 'Backend Engineer',
      place: 'US - Remote',
      workplace: 'Remote',
      pay: '',
      score: 6,
      techs: [],
    },
    {
      id: 'remote-us-parens',
      title: 'Backend Engineer',
      place: 'Remote (US)',
      workplace: 'Remote',
      pay: '',
      score: 6,
      techs: [],
    },
    {
      id: 'nyc-punct',
      title: 'Backend Engineer',
      place: 'NYC, NY',
      workplace: 'On-site',
      pay: '',
      score: 0,
      techs: [],
    },
    {
      id: 'cpp',
      title: 'Systems Engineer',
      place: 'Seattle, WA',
      workplace: 'On-site',
      pay: '',
      score: 8,
      techs: [],
      skills: [{ name: 'C++', status: 'strong', factIds: [], projectIds: [] }],
    },
    {
      id: 'unrated',
      title: 'Backend Engineer',
      place: 'Denver, CO',
      workplace: 'On-site',
      pay: '',
      score: -1,
      techs: [],
      unrated: true,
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
            if (seed.unrated) {
              // Default fit row: state 'rating', score 0. A score bound must
              // not match it (and must not crash on the unrated row).
              yield* db.unsafe(
                `INSERT INTO jobs_fits (organization_id, id, state, score, grade, recommendation, depth, requested_at, rated_at, technologies)
                 VALUES (?, ?, 'rating', 0, '', '', '', ?, ?, ?)`,
                [org, seed.id, t, t, '[]'],
              );
            } else if (seed.score > 0) {
              yield* db.unsafe(
                `INSERT INTO jobs_fits (organization_id, id, state, score, grade, recommendation, depth, requested_at, rated_at, technologies, skills)
                 VALUES (?, ?, 'rated', ?, 'A', 'Apply', 'deep', ?, ?, ?, ?)`,
                [
                  org,
                  seed.id,
                  seed.score,
                  t,
                  t,
                  JSON.stringify(seed.techs),
                  JSON.stringify(seed.skills ?? []),
                ],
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
        cpp: ids(yield* query({ skill: 'C++' })),
        scoreMaxOnly: ids(yield* query({ scoreMax: 5 })),
      };
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );

  expect(result.nyc).toEqual(['nyc-punct', 'ny-remote']);
  expect(result.austinTx).toEqual(['tx-remote']);
  expect(result.austin).toEqual(['tx-remote']);
  expect(result.remoteUs).toEqual([
    'remote-us-parens',
    'us-remote-form',
    'remote-us',
    'tx-remote',
    'ny-remote',
  ]);
  expect(result.remote).toEqual([
    'remote-us-parens',
    'us-remote-form',
    'remote-india',
    'remote-ca',
    'remote-us',
    'london',
    'tx-remote',
    'ny-remote',
  ]);
  expect(result.backend).toEqual([
    'unrated',
    'nyc-punct',
    'remote-us-parens',
    'us-remote-form',
    'remote-india',
    'remote-ca',
    'sf',
    'london',
    'tx-remote',
    'ny-remote',
  ]);
  expect(result.typescript).toEqual(['remote-us', 'ny-remote']);
  expect(result.payMin).toEqual(['remote-us', 'ny-remote']);
  expect(result.payMax).toEqual(['sf', 'tx-remote']);
  expect(result.scoreMin).toEqual([
    'cpp',
    'remote-india',
    'remote-ca',
    'remote-us',
    'london',
    'ny-remote',
  ]);
  expect(result.scoreRange).toEqual([
    'cpp',
    'remote-us-parens',
    'us-remote-form',
    'remote-us',
    'ny-remote',
  ]);
  expect(result.combined).toEqual(['ny-remote']);
  expect(result.cpp).toEqual(['cpp']);
  // Unrated rows never match a score bound; scoreMax 5 keeps rated 3 and 5.
  expect(result.scoreMaxOnly).toEqual(['sf', 'tx-remote']);
});

test('remote-us rejects foreign remotes and accepts US-remote spellings', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      const seeds = [
        ['ca', 'Remote, Canada'],
        ['in', 'Remote, India'],
        ['dk', 'Remote, Denmark'],
        ['mx', 'Remote, Mexico'],
        ['fr', 'Remote, Paris'],
        ['nl', 'Remote, Netherlands'],
        ['bc', 'Remote, Vancouver'],
        ['co', 'Remote, Colombia'],
        ['es', 'Remote, Madrid'],
        ['qc', 'Remote, Montreal'],
        ['pl', 'Remote, Warsaw'],
        ['gb', 'Remote, Scotland'],
        ['us1', 'US - Remote'],
        ['us2', 'US Remote'],
        ['us3', 'Remote (US)'],
        ['us4', 'Remote, United States'],
        ['us5', 'Remote, USA'],
        ['us6', 'Remote'],
      ] as const;
      yield* db.withTransaction(
        Effect.gen(function* () {
          for (const [index, [id, place]] of seeds.entries()) {
            yield* db.unsafe(
              `INSERT INTO jobs_jobs (organization_id, id, company, title, place, workplace, pay, source, stage, found_at, updated_at)
               VALUES (?, ?, 'Acme', 'Backend Engineer', ?, 'Remote', '', 'pull', 'Found', ?, ?)`,
              [org, id, place, 1_700_000_000_000 + index * 1000, 1_700_000_000_000 + index * 1000],
            );
          }
        }),
      );
      const page = yield* JobQuery.queryJobs(db, org, {
        limit: 25,
        sort: 'newest',
        workplace: 'remote-us',
      });
      return page.jobs.map((job) => job.id);
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );
  expect(result).toEqual(['us5', 'us4', 'us3', 'us2', 'us1']);
});

test('skillClause matches compact technology $.key for spaced and punctuated queries', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      const t = 1_700_000_000_000;
      yield* db.unsafe(
        `INSERT INTO jobs_jobs (organization_id, id, company, title, place, workplace, pay, source, stage, found_at, updated_at)
         VALUES (?, 'node-job', 'Acme', 'Backend Engineer', 'Remote', 'Remote', '', 'pull', 'Found', ?, ?)`,
        [org, t, t],
      );
      yield* db.unsafe(
        `INSERT INTO jobs_fits (organization_id, id, state, score, grade, recommendation, depth, requested_at, rated_at, technologies, skills)
         VALUES (?, 'node-job', 'rated', 8, 'A', 'Apply', 'deep', ?, ?, ?, '[]')`,
        [org, t, t, JSON.stringify([{ key: 'nodejs', name: 'Node.js' }])],
      );
      const bySpace = yield* JobQuery.queryJobs(db, org, {
        limit: 10,
        sort: 'newest',
        skill: 'Node JS',
      });
      const byHyphen = yield* JobQuery.queryJobs(db, org, {
        limit: 10,
        sort: 'newest',
        skill: 'Node-JS',
      });
      return {
        bySpace: bySpace.jobs.map((job) => job.id),
        byHyphen: byHyphen.jobs.map((job) => job.id),
      };
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );
  expect(result.bySpace).toEqual(['node-job']);
  expect(result.byHyphen).toEqual(['node-job']);
});

test('posted filter narrows by posted_at with found_at fallback across SQL and salary paths', async () => {
  const dayMs = 86_400_000;
  const now = 1_750_000_000_000;
  const manualClock = Clocks.makeManualClock(now);
  const seeds = [
    {
      id: 'posted-recent',
      workplace: 'Remote',
      pay: '160,000–190,000 USD a year',
      postedAt: now - 2 * 3_600_000,
      foundAt: now - 10 * dayMs,
    },
    {
      id: 'posted-exact-24h',
      workplace: 'Remote',
      pay: '150,000 USD per year',
      postedAt: now - dayMs,
      foundAt: now - 10 * dayMs,
    },
    {
      id: 'posted-just-outside-24h',
      workplace: 'Remote',
      pay: '180,000 USD per year',
      postedAt: now - dayMs - 1,
      foundAt: now - 1000,
    },
    {
      id: 'fallback-found-24h',
      workplace: 'Hybrid',
      pay: '170,000 USD per year',
      postedAt: null,
      foundAt: now - 6 * 3_600_000,
    },
    {
      id: 'posted-2d',
      workplace: 'Remote',
      pay: '200,000 USD per year',
      postedAt: now - 2 * dayMs,
      foundAt: now - 2 * dayMs,
    },
    {
      id: 'fallback-found-5d',
      workplace: 'On-site',
      pay: '140,000 USD per year',
      postedAt: null,
      foundAt: now - 5 * dayMs,
    },
    {
      id: 'posted-10d',
      workplace: 'Remote',
      pay: '210,000 USD per year',
      postedAt: now - 10 * dayMs,
      foundAt: now - 10 * dayMs,
    },
  ] as const;

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      yield* db.withTransaction(
        Effect.gen(function* () {
          for (const seed of seeds) {
            yield* db.unsafe(
              `INSERT INTO jobs_jobs (organization_id, id, company, title, place, workplace, pay, source, stage, posted_at, found_at, updated_at)
               VALUES (?, ?, 'Acme', 'Backend Engineer', 'Remote, US', ?, ?, 'pull', 'Found', ?, ?, ?)`,
              [org, seed.id, seed.workplace, seed.pay, seed.postedAt, seed.foundAt, seed.foundAt],
            );
          }
        }),
      );
      const query = (extra: globalThis.Record<string, unknown>) =>
        JobQuery.queryJobs(db, org, { limit: 25, sort: 'newest', ...extra });
      return {
        last24h: ids(yield* query({ posted: '24h' })),
        last3d: ids(yield* query({ posted: '3d' })),
        last7d: ids(yield* query({ posted: '7d' })),
        last24hSalaryAndWorkplace: ids(
          yield* query({ posted: '24h', payMin: 160_000, workplace: 'Remote' }),
        ),
        last3dSalary: ids(yield* query({ posted: '3d', payMin: 180_000 })),
      };
    }).pipe(
      Effect.provide(TestDb.DatabaseTest()),
      Effect.provideService(Clock.Clock, manualClock.clock),
    ),
  );

  expect(result.last24h).toEqual(['fallback-found-24h', 'posted-exact-24h', 'posted-recent']);
  expect(result.last3d).toEqual([
    'posted-just-outside-24h',
    'fallback-found-24h',
    'posted-2d',
    'posted-exact-24h',
    'posted-recent',
  ]);
  expect(result.last7d).toEqual([
    'posted-just-outside-24h',
    'fallback-found-24h',
    'posted-2d',
    'fallback-found-5d',
    'posted-exact-24h',
    'posted-recent',
  ]);
  expect(result.last24hSalaryAndWorkplace).toEqual(['posted-recent']);
  expect(result.last3dSalary).toEqual(['posted-just-outside-24h', 'posted-2d', 'posted-recent']);
});
