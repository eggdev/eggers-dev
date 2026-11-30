import { SyncGroupsFromAccess } from '@repo/access/service/access';
import { accessTables } from '@repo/access/testing/access';
import { OwnerTest } from '@repo/identity/testing/actor';
import { migrateProfile } from '@repo/profile/runtime/server.server';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { OutboxLive } from '@repo/sync/service/jobs';
import { DatabaseTest } from '@repo/sync/testing/database';
import { Layer } from 'effect';

/** The profile table, for the test database of a package that reads the profile. */
export function profileTables(db: DrizzleDatabase) {
  return migrateProfile(db);
}

/**
 * A fresh in-memory database with the profile table, the `SyncGroups` seam
 * that the access rule of a server change reads, the outbox and the test
 * owner, whose organization the public route reads.
 */
export const ProfileTest = () =>
  Layer.provideMerge(
    Layer.mergeAll(SyncGroupsFromAccess, OutboxLive, OwnerTest()),
    DatabaseTest(accessTables, migrateProfile),
  );
