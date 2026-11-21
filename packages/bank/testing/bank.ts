import { SyncGroupsFromAccess } from '@repo/access/service/access';
import { accessTables } from '@repo/access/testing/access';
import { migrateBank } from '@repo/bank/runtime/server.server';
import { OwnerTest } from '@repo/identity/testing/actor';
import { OutboxLive } from '@repo/sync/service/jobs';
import { DatabaseTest } from '@repo/sync/testing/database';
import { Layer } from 'effect';

/**
 * A fresh in-memory database with the bank tables, the `SyncGroups` seam
 * that the access rule of a server change reads, the outbox and the test
 * owner, whose organization the public route reads.
 */
export const BankTest = () =>
  Layer.provideMerge(
    Layer.mergeAll(SyncGroupsFromAccess, OutboxLive, OwnerTest()),
    DatabaseTest(accessTables, migrateBank),
  );
