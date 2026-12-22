import { expect, test } from 'bun:test';

import * as Jobs from '@repo/jobs/repo/jobs';
import * as Sources from '@repo/jobs/repo/sources';
import * as JobsTesting from '@repo/jobs/testing/jobs';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

const org = 'sources-prefix-org';
const at = new Date('2026-12-22T00:00:00.000Z');

function makeJob(id: string, postingKey: string) {
  return {
    ...Jobs.unappliedJob,
    id,
    organizationId: org,
    company: 'Acme',
    companyId: '',
    title: `Role ${id}`,
    place: 'Remote',
    posting: '',
    url: `https://example.com/${id}`,
    source: 'catalog' as const,
    postingKey,
    stage: 'Found' as const,
    listed: true,
    readState: 'done' as const,
    readProblem: '' as const,
    foundAt: at,
    updatedAt: at,
    promptAlerts: [],
  };
}

test('jobsWithKeyPrefix matches _, %, and long complex prefixes without SQLite LIKE errors', async () => {
  const complexPrefix = `greenhouse:${'a_b%'.repeat(50)}:`;
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Jobs.saveJob(db, makeJob('exact-under', 'greenhouse:my_board:1'));
      yield* Jobs.saveJob(db, makeJob('false-under', 'greenhouse:myXboard:1'));
      yield* Jobs.saveJob(db, makeJob('exact-pct', 'greenhouse:50%off:1'));
      yield* Jobs.saveJob(db, makeJob('false-pct', 'greenhouse:5000off:1'));
      yield* Jobs.saveJob(db, makeJob('exact-complex', `${complexPrefix}99`));
      yield* Jobs.saveJob(db, makeJob('other-complex', `${complexPrefix.slice(0, -1)}X:99`));

      const under = yield* Sources.jobsWithKeyPrefix(db, org, 'catalog', 'greenhouse:my_board:');
      const pct = yield* Sources.jobsWithKeyPrefix(db, org, 'catalog', 'greenhouse:50%off:');
      const complex = yield* Sources.jobsWithKeyPrefix(db, org, 'catalog', complexPrefix);
      const empty = yield* Sources.jobsWithKeyPrefix(db, org, 'catalog', '');
      return {
        under: under.map((j) => j.id),
        pct: pct.map((j) => j.id),
        complex: complex.map((j) => j.id),
        emptyCount: empty.length,
      };
    }).pipe(Effect.provide(JobsTesting.JobsTest())),
  );

  expect(result.under).toEqual(['exact-under']);
  expect(result.pct).toEqual(['exact-pct']);
  expect(result.complex).toEqual(['exact-complex']);
  expect(result.emptyCount).toBe(6);
});
