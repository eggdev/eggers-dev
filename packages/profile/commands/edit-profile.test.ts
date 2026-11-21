import { expect, test } from 'bun:test';

import { testActor } from '@repo/identity/testing/actor';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import { editProfile, profileId, profileRecord } from '@repo/profile/contract/profile';
import { findProfile } from '@repo/profile/repo/profile';
import { profileClient } from '@repo/profile/runtime/client';
import { ProfileTest } from '@repo/profile/testing/profile';
import { createPool } from '@repo/sync/runtime/pool';
import { Database } from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect } from 'effect';

const at = '2026-11-21T12:00:00.000Z';

test('the local change shows each edited field at once, and keeps the others', () => {
  const pool = createPool(profileClient.localChanges, profileClient.contract);
  pool.run(editProfile, { name: 'Robin Vale', at });
  pool.run(editProfile, { headline: 'Backend engineer', at });
  expect(pool.get(profileRecord, profileId)).toMatchObject({
    name: 'Robin Vale',
    headline: 'Backend engineer',
    email: '',
    links: [],
  });
});

function server<A, E>(program: Effect.Effect<A, E, Database | Outbox | SyncGroups>) {
  return Effect.runPromise(program.pipe(Effect.provide(ProfileTest())));
}

test('the server makes the profile at the first edit, and two edits of two fields both stand', async () => {
  const [changes, stored] = await server(
    Effect.gen(function* () {
      const db = yield* Database;
      const actor = testActor;
      yield* editProfileServer.run({ name: 'Robin Vale', at }, { db, actor });
      const second = yield* editProfileServer.run(
        { pitch: 'I make payments boring.', links: [{ label: 'Site', url: 'example.com' }], at },
        { db, actor },
      );
      return [second, yield* findProfile(db, actor.organizationId)];
    }),
  );
  expect(changes[0]?.groups).toEqual([`org:${testActor.organizationId}`]);
  expect(changes[0]?.data).toMatchObject({ name: 'Robin Vale', pitch: 'I make payments boring.' });
  expect(stored).toMatchObject({ name: 'Robin Vale', pitch: 'I make payments boring.' });
});

test('the server refuses a value that the profile does not take, and writes nothing', async () => {
  const [refused, stored] = await server(
    Effect.gen(function* () {
      const db = yield* Database;
      const actor = testActor;
      const failure = yield* editProfileServer
        .run({ name: 'Robin Vale', email: 'robin.vale', at }, { db, actor })
        .pipe(Effect.flip);
      return [failure, yield* findProfile(db, actor.organizationId)];
    }),
  );
  expect(refused).toMatchObject({
    code: 'invalid-value',
    reason: 'Enter an email address such as name@example.com.',
  });
  expect(stored).toBeUndefined();
});
