import type { DurableObjectStorage } from '@cloudflare/workers-types';
import { SqliteClient } from '@effect/sql-sqlite-do';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import { Database } from '@repo/sync/service/database';
import * as DoDrizzle from 'drizzle-orm/effect-sqlite-do';
import { Layer } from 'effect';

/**
 * The authority database in the SQLite storage of a Durable Object, the one
 * process that holds the data. The driver takes the storage, not only
 * `storage.sql`, so a transaction is `storage.transaction()`. This file
 * imports nothing of Bun, because the Worker bundles it.
 */
export function DatabaseDurableObject(storage: DurableObjectStorage) {
  return Layer.merge(Layer.effect(Database)(DoDrizzle.makeWithDefaults({})), WakeLocal).pipe(
    Layer.provide(SqliteClient.layer({ storage })),
  );
}
