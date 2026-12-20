import { expect, test } from 'bun:test';

import { testActor } from '@repo/identity/testing/actor';
import { profileId } from '@repo/profile/contract/profile';
import { findProfile, toRecord, toRow } from '@repo/profile/repo/profile';
import { ProfileTest } from '@repo/profile/testing/profile';
import { Database } from '@repo/sync/service/database';
import { sql } from 'drizzle-orm';
import { Effect } from 'effect';

const record = {
  id: 'profile',
  name: 'Robin Vale',
  headline: 'Backend engineer',
  pitch: 'I make payments boring.',
  howIWork: 'Write small tests before touching state.',
  voice: 'Short sentences.',
  email: 'robin.vale@example.com',
  phone: '',
  place: 'Lisbon',
  links: [{ label: 'Site', url: 'https://example.com/robin' }],
  searchTitle: 'Robin Vale, payments engineer',
  searchDescription: 'Payments that never drop.',
  previewImage: 'https://example.com/robin.png',
  showInSearch: false,
  updatedAt: '2026-10-28T12:30:00.000Z',
};

test('a profile record becomes a row and comes back the same', () => {
  expect(toRecord(toRow(record, 'org-a'))).toEqual(record);
});

test('a row written with only its required fields reads with the switch on and each search field empty', async () => {
  const stored = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      yield* db.run(
        sql`insert into profiles (id, organization_id, name, updated_at) values (${profileId}, ${testActor.organizationId}, 'Robin Vale', ${Date.now()})`,
      );
      return yield* findProfile(db, testActor.organizationId);
    }).pipe(Effect.provide(ProfileTest())),
  );
  expect(stored).toMatchObject({
    name: 'Robin Vale',
    howIWork: '',
    searchTitle: '',
    searchDescription: '',
    previewImage: '',
    showInSearch: true,
  });
});
