import * as Access from '@repo/access/service/access';
import * as AccessModule from '@repo/access/testing/access';
import * as Bank from '@repo/bank/contract/bank';
import type { TechnologyMatch } from '@repo/bank/contract/technologies';
import * as TechnologyRepo from '@repo/bank/repo/technologies';
import * as Server from '@repo/bank/runtime/server.server';
import * as ActorTesting from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import * as ModelTesting from '@repo/model/testing/model';
import type * as SyncDb from '@repo/sync/service/database';
import * as EventLog from '@repo/sync/service/event-log';
import * as Jobs from '@repo/sync/service/jobs';
import * as DatabaseTesting from '@repo/sync/testing/database';
import { Effect, Layer } from 'effect';

/** The bank tables, for the test database of a package that reads the bank. */
export function bankTables(db: SyncDb.SqlDatabase) {
  return Server.migrateBank(db);
}

/**
 * A fresh in-memory database with the bank tables, the `SyncGroups` seam
 * that the access rule of a server change reads, the outbox and the test
 * owner, whose organization the public route reads.
 */
export const BankTest = () =>
  Layer.provideMerge(
    Layer.mergeAll(Access.SyncGroupsFromAccess, Jobs.OutboxLive, ActorTesting.OwnerTest()),
    DatabaseTesting.DatabaseTest(AccessModule.accessTables, Server.migrateBank),
  );

/**
 * `BankTest` with the event log that a job commits through, and a model for
 * the search of technologies. The model is not connected unless a test
 * passes a fake one from `@repo/model`. The log has no timed read, so a
 * test may run on a `TestClock`.
 */
export const BankJobsTest = (model: Layer.Layer<Model> = ModelTesting.ModelNotConnected) =>
  Layer.provideMerge(
    Layer.mergeAll(EventLog.eventLog([Bank.bankContract], { rereadEvery: 'never' }), model),
    BankTest(),
  );

/** Writes technologies that the server found on a project, as suggestions, the way the search does. */
export function suggestTechnologies(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  projectId: string,
  found: ReadonlyArray<TechnologyMatch>,
  at: Date,
) {
  return Effect.all(
    found.map((match) =>
      TechnologyRepo.saveTechnology(db, {
        id: Bank.technologyIdOf(projectId, match.key),
        organizationId,
        projectId,
        key: match.key,
        name: match.name,
        status: 'suggested',
        source: 'found',
        evidence: match.evidence,
        createdAt: at,
        updatedAt: at,
      }),
    ),
  );
}
