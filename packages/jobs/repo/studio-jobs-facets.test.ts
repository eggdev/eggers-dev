import { expect, test } from 'bun:test';

import * as Facets from '@repo/jobs/repo/studio-jobs-facets';
import * as Server from '@repo/jobs/runtime/server.server';
import * as SyncDb from '@repo/sync/service/database';
import * as TestDb from '@repo/sync/testing/database';
import { Effect } from 'effect';

const org = 'org-facets';
const now = 1_700_000_000_000;

test('queryJobFacets groups skills and technologies by name across fits without collapsing rows', async () => {
  const facets = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      yield* db.unsafe(
        `INSERT INTO jobs_jobs (organization_id, id, company, title, place, department, posting_key, url, source, stage, listed, found_at, updated_at)
         VALUES (?, 'j1', 'Acme', 'Engineer', 'Oslo', 'Engineering', 'k1', 'https://acme.example/1', 'pull', 'Found', 1, ?, ?),
                (?, 'j2', 'Acme', 'Engineer', 'Berlin', 'Platform', 'k2', 'https://acme.example/2', 'pull', 'Found', 1, ?, ?)`,
        [org, now, now, org, now, now],
      );
      yield* db.unsafe(
        `INSERT INTO jobs_fits (organization_id, id, state, score, grade, recommendation, depth, requested_at, rated_at, skills, technologies)
         VALUES (?, 'j1', 'rated', 8, 'A', 'Apply', 'deep', ?, ?, ?, ?),
                (?, 'j2', 'rated', 7, 'B', 'Apply', 'deep', ?, ?, ?, ?)`,
        [
          org,
          now,
          now,
          JSON.stringify([{ name: 'Go' }, { name: 'Rust' }]),
          JSON.stringify([
            { key: 'ts', name: 'TypeScript' },
            { key: 'sql', name: 'SQL' },
          ]),
          org,
          now,
          now,
          JSON.stringify([{ name: 'Go' }]),
          JSON.stringify([{ key: 'ts', name: 'TypeScript' }]),
        ],
      );
      return yield* Facets.queryJobFacets(db, org);
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );

  expect(facets.places.toSorted()).toEqual(['Berlin', 'Oslo']);
  expect(facets.roles.toSorted()).toEqual(['Engineering', 'Platform']);
  expect(facets.skills).toEqual(['Go', 'TypeScript', 'Rust', 'SQL']);
});
