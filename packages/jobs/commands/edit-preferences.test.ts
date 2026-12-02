import { expect, test } from 'bun:test';

import { testActor } from '@repo/identity/testing/actor';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import { findPreferences } from '@repo/jobs/repo/jobs';
import { JobsTest } from '@repo/jobs/testing/jobs';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import { Effect } from 'effect';

const org = testActor.organizationId;
const at = '2026-11-21T12:00:00.000Z';
let stamp = 0;

const edit = (input: object) =>
  Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      editPreferencesServer.run({ ...input, at }, { db: tx, actor: testActor }),
    );
  });

const reasonOf = (error: unknown) =>
  error !== null && typeof error === 'object' && 'reason' in error ? String(error.reason) : '';

test('the server keeps the hard stops clean, keeps the lists, and refuses a pay floor out of range', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* edit({ places: ['Oslo'] });
      yield* edit({
        authorizedIn: [' Norway ', 'norway', '', 'Sweden'],
        needsSponsorship: true,
        payFloor: 900_000,
        payCurrency: 'NOK',
        workplaces: ['On-site', 'Remote', 'Remote'],
      });
      const refused = yield* Effect.all(
        [-1, 1.5, 10_000_001].map((payFloor) => edit({ payFloor }).pipe(Effect.flip)),
      );
      return { row: yield* findPreferences(yield* Database, org), refused: refused.map(reasonOf) };
    }).pipe(Effect.provide(JobsTest())),
  );
  expect(result.row).toMatchObject({
    places: ['Oslo'],
    authorizedIn: ['Norway', 'Sweden'],
    needsSponsorship: true,
    payFloor: 900_000,
    payCurrency: 'NOK',
    workplaces: ['Remote', 'On-site'],
  });
  // A floor that is not a whole number fails the contract before the command runs.
  expect(result.refused).toEqual([
    'The pay floor is a whole number up to 10,000,000.',
    'The input of jobs/edit-preferences is not valid.',
    'The pay floor is a whole number up to 10,000,000.',
  ]);
});
