import { SyncGroupsFromAccess } from '@repo/access/service/access';
import { accessTables } from '@repo/access/testing/access';
import { bankTables } from '@repo/bank/testing/bank';
import { OwnerTest } from '@repo/identity/testing/actor';
import { profileTables } from '@repo/profile/testing/profile';
import { OutboxLive } from '@repo/sync/service/jobs';
import { DatabaseTest } from '@repo/sync/testing/database';
import { Layer } from 'effect';

/**
 * A fresh in-memory database with the bank and profile tables, the seams
 * that their commands read, and the test owner, whose organization the
 * public chat reads. A test adds the model it wants.
 */
export const ChatTest = () =>
  Layer.provideMerge(
    Layer.mergeAll(SyncGroupsFromAccess, OutboxLive, OwnerTest()),
    DatabaseTest(accessTables, bankTables, profileTables),
  );
