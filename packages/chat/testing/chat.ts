import * as Access from '@repo/access/service/access';
import * as AccessTesting from '@repo/access/testing/access';
import * as Bank from '@repo/bank/testing/bank';
import * as ServerServer from '@repo/chat/runtime/server.server';
import * as Actor from '@repo/identity/testing/actor';
import * as Profile from '@repo/profile/testing/profile';
import * as Jobs from '@repo/sync/service/jobs';
import * as Database from '@repo/sync/testing/database';
import { Layer } from 'effect';

/**
 * A fresh in-memory database with the bank, profile and chat tables, the seams
 * that their commands read, and the test owner, whose organization the
 * public chat reads. A test adds the model it wants.
 */
export const ChatTest = () =>
  Layer.provideMerge(
    Layer.mergeAll(
      Access.SyncGroupsFromAccess,
      Jobs.OutboxLive,
      Actor.OwnerTest(),
      Actor.ActorsTest(),
    ),
    Database.DatabaseTest(
      AccessTesting.accessTables,
      Bank.bankTables,
      Profile.profileTables,
      ServerServer.migrateChat,
    ),
  );
