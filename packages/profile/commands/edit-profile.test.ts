import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import * as Profile from '@repo/profile/contract/profile';
import * as Profile2 from '@repo/profile/repo/profile';
import { profileClient } from '@repo/profile/runtime/client';
import * as Profile3 from '@repo/profile/testing/profile';
import * as Pool from '@repo/sync/runtime/pool';
import * as Database2 from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect } from 'effect';

const at = '2026-11-21T12:00:00.000Z';

test('the local change shows each edited field at once, and keeps the others', () => {
  const pool = Pool.createPool(profileClient.localChanges, profileClient.contract);
  pool.run(Profile.editProfile, { name: 'Robin Vale', at });
  pool.run(Profile.editProfile, { headline: 'Backend engineer', at });
  expect(pool.get(Profile.profileRecord, Profile.profileId)).toMatchObject({
    name: 'Robin Vale',
    headline: 'Backend engineer',
    email: '',
    links: [],
    searchTitle: '',
    showInSearch: true,
  });
  pool.run(Profile.editProfile, {
    showInSearch: false,
    searchTitle: 'Robin Vale, engineer',
    howIWork: 'Test edge cases before writing UI.',
    at,
  });
  expect(pool.get(Profile.profileRecord, Profile.profileId)).toMatchObject({
    name: 'Robin Vale',
    searchTitle: 'Robin Vale, engineer',
    howIWork: 'Test edge cases before writing UI.',
    showInSearch: false,
  });
});

function server<A, E>(program: Effect.Effect<A, E, Database2.Database | Outbox | SyncGroups>) {
  return Effect.runPromise(program.pipe(Effect.provide(Profile3.ProfileTest())));
}

test('the server makes the profile at the first edit, and two edits of two fields both stand', async () => {
  const [changes, stored] = await server(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const actor = Actor.testActor;
      yield* editProfileServer.run({ name: 'Robin Vale', at }, { db, actor });
      const second = yield* editProfileServer.run(
        {
          pitch: 'I make payments boring.',
          howIWork: 'Keep systems observable and small.',
          links: [{ label: 'Site', url: 'example.com' }],
          at,
        },
        { db, actor },
      );
      return [second, yield* Profile2.findProfile(db, actor.organizationId)];
    }),
  );
  expect(changes[0]?.groups).toEqual([`org:${Actor.testActor.organizationId}`]);
  expect(changes[0]?.data).toMatchObject({
    name: 'Robin Vale',
    pitch: 'I make payments boring.',
    howIWork: 'Keep systems observable and small.',
  });
  expect(stored).toMatchObject({
    name: 'Robin Vale',
    pitch: 'I make payments boring.',
    howIWork: 'Keep systems observable and small.',
  });
});

test('the server keeps the search fields, and turning the switch off stands', async () => {
  const stored = await server(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const actor = Actor.testActor;
      yield* editProfileServer.run(
        { searchTitle: 'Robin Vale, engineer', previewImage: 'https://example.com/a.png', at },
        { db, actor },
      );
      yield* editProfileServer.run({ showInSearch: false, at }, { db, actor });
      return yield* Profile2.findProfile(db, actor.organizationId);
    }),
  );
  expect(stored).toMatchObject({
    searchTitle: 'Robin Vale, engineer',
    searchDescription: '',
    previewImage: 'https://example.com/a.png',
    showInSearch: false,
  });
});

test('the server refuses a value that the profile does not take, and writes nothing', async () => {
  const [refused, stored] = await server(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const actor = Actor.testActor;
      const failure = yield* editProfileServer
        .run({ name: 'Robin Vale', email: 'robin.vale', at }, { db, actor })
        .pipe(Effect.flip);
      return [failure, yield* Profile2.findProfile(db, actor.organizationId)];
    }),
  );
  expect(refused).toMatchObject({
    code: 'invalid-value',
    reason: 'Enter an email address such as name@example.com.',
  });
  expect(stored).toBeUndefined();
});

test('the server refuses a howIWork string past 220 characters', async () => {
  const refused = await server(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      return yield* editProfileServer
        .run({ howIWork: 'x'.repeat(221), at }, { db, actor: Actor.testActor })
        .pipe(Effect.flip);
    }),
  );
  expect(refused).toMatchObject({
    code: 'invalid-input',
    reason: 'The input of profile/edit is not valid.',
  });
});

test('the server refuses a preview image that is not a web address', async () => {
  const refused = await server(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      return yield* editProfileServer
        .run({ previewImage: 'ftp://example.com/a.png', at }, { db, actor: Actor.testActor })
        .pipe(Effect.flip);
    }),
  );
  expect(refused).toMatchObject({
    code: 'invalid-value',
    reason: 'Enter the web address of an image, such as https://example.com/photo.jpg.',
  });
});
