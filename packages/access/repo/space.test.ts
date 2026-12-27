import { expect, test } from 'bun:test';

import type * as AccessContract from '@repo/access/contract/access';
import * as membership from '@repo/access/repo/membership';
import * as space from '@repo/access/repo/space';
import * as Access from '@repo/access/testing/access';
import * as Database2 from '@repo/sync/service/database';
import { skipWrites } from '@repo/sync/testing/skip-writes';
import { Effect } from 'effect';

function spaceFixture(record: AccessContract.Space, organizationId: string): space.SpaceRow {
  return {
    id: record.id,
    organizationId,
    name: record.name,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

function membershipFixture(
  record: AccessContract.Membership,
  organizationId: string,
): membership.MembershipRow {
  return {
    organizationId,
    spaceId: record.spaceId,
    userId: record.userId,
    joinedAt: new Date(record.joinedAt),
  };
}

test('a space record becomes a row and comes back the same', () => {
  const record = {
    id: 'space-1',
    name: 'Design',
    createdAt: '2026-10-28T12:00:00.000Z',
    updatedAt: '2026-10-28T12:30:00.000Z',
  };
  expect(space.toRecord(spaceFixture(record, 'org-a'))).toEqual(record);
});

test('a membership record becomes a row and comes back the same', () => {
  const record = {
    id: 'space-1:user-a',
    spaceId: 'space-1',
    userId: 'user-a',
    joinedAt: '2026-10-28T12:00:00.000Z',
  };
  expect(membership.toRecord(membershipFixture(record, 'org-a'))).toEqual(record);
});

test('a space is in its organization group, and a membership only in its user group', () => {
  const row = spaceFixture(
    {
      id: 's',
      name: 'S',
      createdAt: '2026-10-28T12:00:00.000Z',
      updatedAt: '2026-10-28T12:00:00.000Z',
    },
    'org-a',
  );
  expect(space.spaceChange(row).groups).toEqual(['org:org-a']);
  const member = membershipFixture(
    { id: 's:u', spaceId: 's', userId: 'u', joinedAt: '2026-10-28T12:00:00.000Z' },
    'org-a',
  );
  expect(membership.joinedChange(member).groups).toEqual(['user:u']);
  expect(membership.leftChange(member).action).toBe('delete');
});

const design = spaceFixture(
  {
    id: 'design',
    name: 'Design',
    createdAt: '2026-10-28T12:00:00.000Z',
    updatedAt: '2026-10-28T12:00:00.000Z',
  },
  'org-a',
);
const joined = membershipFixture(
  { id: 'design:u', spaceId: 'design', userId: 'u', joinedAt: '2026-10-28T12:00:00.000Z' },
  'org-a',
);

test('a new space and a new membership return the rows that the database holds', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const written = [
        yield* space.insertSpace(db, design),
        yield* membership.insertMembership(db, joined),
      ];
      const stored = [
        yield* space.findSpace(db, 'org-a', 'design'),
        yield* membership.findMembership(db, 'org-a', 'design', 'u'),
      ];
      return { written, stored };
    }).pipe(Effect.provide(Access.AccessTest())),
  );
  expect<unknown>(result.written).toEqual(result.stored);
  expect(result.written).toEqual([design, joined]);
});

test('a space or a membership that the database does not store fails, and never returns its input', async () => {
  const failures = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* skipWrites(db, 'spaces');
      yield* skipWrites(db, 'space_memberships');
      return [
        yield* space.insertSpace(db, design).pipe(Effect.flip),
        yield* membership.insertMembership(db, joined).pipe(Effect.flip),
      ];
    }).pipe(Effect.provide(Access.AccessTest())),
  );
  expect(failures).toMatchObject([
    { _tag: 'RowNotStored', table: 'spaces' },
    { _tag: 'RowNotStored', table: 'space_memberships' },
  ]);
});
