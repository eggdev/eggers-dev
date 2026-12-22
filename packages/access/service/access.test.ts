import { expect, test } from 'bun:test';

import { createSpaceServer } from '@repo/access/commands/create-space.server';
import { joinSpaceServer } from '@repo/access/commands/join-space.server';
import { leaveSpaceServer } from '@repo/access/commands/leave-space.server';
import * as Access2 from '@repo/access/service/access';
import * as Access3 from '@repo/access/testing/access';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';

const at = '2026-10-28T12:00:00.000Z';
const owner = { userId: 'user-a', organizationId: 'org-a' };
const other = { userId: 'user-b', organizationId: 'org-a' };

test('every actor loads its organization and user groups at once, and each of its spaces on request', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const access = yield* Access2.Access;
      yield* createSpaceServer.run({ id: 'design', name: 'Design', at }, { db, actor: owner });
      const before = yield* access.groupsFor(other);
      yield* joinSpaceServer.run({ spaceId: 'design', at }, { db, actor: other });
      const joined = yield* access.groupsFor(other);
      yield* leaveSpaceServer.run({ spaceId: 'design' }, { db, actor: other });
      const left = yield* access.groupsFor(other);
      return { owner: yield* access.groupsFor(owner), before, joined, left };
    }).pipe(Effect.provide(Access3.AccessTest())),
  );
  expect(result.owner).toEqual({
    eager: ['org:org-a', 'user:user-a'],
    lazy: ['space:general', 'space:design'],
  });
  expect(result.before.lazy).toEqual(['space:general']);
  expect(result.joined.lazy).toEqual(['space:general', 'space:design']);
  expect(result.left.lazy).toEqual(['space:general']);
});

test('a repeated create or join returns the stored rows, and changes nothing', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const create = (name: string) =>
        createSpaceServer.run({ id: 'design', name, at }, { db, actor: owner });
      const join = () => joinSpaceServer.run({ spaceId: 'design', at }, { db, actor: other });
      const created = [yield* create('Design'), yield* create('Other')];
      const joined = [yield* join(), yield* join()];
      return { created, joined };
    }).pipe(Effect.provide(Access3.AccessTest())),
  );
  expect<unknown>(result.created[1]).toEqual([result.created[0]?.[0]]);
  expect(result.created[1]?.[0]?.data).toMatchObject({ name: 'Design' });
  expect(result.joined[1]).toEqual(result.joined[0]);
});

test('no one can leave the general space, and only a member can leave a space', async () => {
  const reasons = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const general = yield* leaveSpaceServer
        .run({ spaceId: 'general' }, { db, actor: owner })
        .pipe(Effect.flip);
      const outsider = yield* leaveSpaceServer
        .run({ spaceId: 'design' }, { db, actor: other })
        .pipe(Effect.flip);
      return [general, outsider];
    }).pipe(Effect.provide(Access3.AccessTest())),
  );
  expect(reasons).toMatchObject([
    { code: 'general-space', reason: 'No one can leave the general space.' },
    { code: 'not-a-member', reason: 'You are not a member of this space.' },
  ]);
});

test('the group write check passes the actor own groups and its spaces, and fails every other group', async () => {
  const checks = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const access = yield* Access2.Access;
      yield* createSpaceServer.run({ id: 'design', name: 'Design', at }, { db, actor: owner });
      const can = (actor: typeof owner, group: string) => access.canUseGroup(db, actor, group);
      return [
        yield* can(owner, 'org:org-a'),
        yield* can(owner, 'user:user-a'),
        yield* can(owner, 'space:general'),
        yield* can(owner, 'space:design'),
        yield* can(other, 'space:design'),
        yield* can(other, 'user:user-a'),
        yield* can(owner, 'org:org-b'),
        yield* can(owner, 'team:x'),
      ];
    }).pipe(Effect.provide(Access3.AccessTest())),
  );
  expect(checks).toEqual([true, true, true, true, false, false, false, false]);
});
