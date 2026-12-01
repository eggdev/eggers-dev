import { SyncGroupsFromAccess } from '@repo/access/service/access';
import { accessTables } from '@repo/access/testing/access';
import { bankContract, technologyIdOf } from '@repo/bank/contract/bank';
import type { TechnologyMatch } from '@repo/bank/contract/technologies';
import { saveTechnology } from '@repo/bank/repo/technologies';
import { migrateBank } from '@repo/bank/runtime/server.server';
import { OwnerTest } from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import { ModelNotConnected } from '@repo/model/testing/model';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { eventLog } from '@repo/sync/service/event-log';
import { OutboxLive } from '@repo/sync/service/jobs';
import { DatabaseTest } from '@repo/sync/testing/database';
import { Effect, Layer } from 'effect';

/** The bank tables, for the test database of a package that reads the bank. */
export function bankTables(db: DrizzleDatabase) {
  return migrateBank(db);
}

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

/**
 * `BankTest` with the event log that a job commits through, and a model for
 * the search of technologies. The model is not connected unless a test
 * passes a fake one from `@repo/model`. The log has no timed read, so a
 * test may run on a `TestClock`.
 */
export const BankJobsTest = (model: Layer.Layer<Model> = ModelNotConnected) =>
  Layer.provideMerge(
    Layer.mergeAll(eventLog([bankContract], { rereadEvery: 'never' }), model),
    BankTest(),
  );

/** Writes technologies that the server found on a project, as suggestions, the way the search does. */
export function suggestTechnologies(
  db: DrizzleDatabase,
  organizationId: string,
  projectId: string,
  found: ReadonlyArray<TechnologyMatch>,
  at: Date,
) {
  return Effect.all(
    found.map((match) =>
      saveTechnology(db, {
        id: technologyIdOf(projectId, match.key),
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
