import { SyncGroupsFromAccess } from '@repo/access/service/access';
import { accessTables } from '@repo/access/testing/access';
import { bankTables } from '@repo/bank/testing/bank';
import { migrateChat } from '@repo/chat/runtime/server.server';
import { ActorsTest, OwnerTest } from '@repo/identity/testing/actor';
import { profileTables } from '@repo/profile/testing/profile';
import { OutboxLive } from '@repo/sync/service/jobs';
import { DatabaseTest } from '@repo/sync/testing/database';
import { Layer } from 'effect';

/**
 * A fresh in-memory database with the bank, profile and chat tables, the seams
 * that their commands read, and the test owner, whose organization the
 * public chat reads. A test adds the model it wants.
 */
export const ChatTest = () =>
  Layer.provideMerge(
    Layer.mergeAll(SyncGroupsFromAccess, OutboxLive, OwnerTest(), ActorsTest()),
    DatabaseTest(accessTables, bankTables, profileTables, migrateChat),
  );
