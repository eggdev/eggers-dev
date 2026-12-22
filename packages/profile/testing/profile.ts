import * as Access from '@repo/access/service/access';
import * as AccessTesting from '@repo/access/testing/access';
import * as Actor from '@repo/identity/testing/actor';
import * as ServerServer from '@repo/profile/runtime/server.server';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Jobs from '@repo/sync/service/jobs';
import * as Database from '@repo/sync/testing/database';
import { Layer } from 'effect';

/** The profile table, for the test database of a package that reads the profile. */
export function profileTables(db: SqlDatabase) {
  return ServerServer.migrateProfile(db);
}

/**
 * A fresh in-memory database with the profile table, the `SyncGroups` seam
 * that the access rule of a server change reads, the outbox and the test
 * owner, whose organization the public route reads.
 */
export const ProfileTest = () =>
  Layer.provideMerge(
    Layer.mergeAll(Access.SyncGroupsFromAccess, Jobs.OutboxLive, Actor.OwnerTest()),
    Database.DatabaseTest(AccessTesting.accessTables, ServerServer.migrateProfile),
  );
