import type { DurableObjectStorage } from '@cloudflare/workers-types';
import { SqliteClient } from '@effect/sql-sqlite-do';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import * as Database2 from '@repo/sync/service/database';
import { Effect, Layer } from 'effect';

const DatabaseFromSqlite = Layer.effect(Database2.Database)(
  Effect.gen(function* () {
    return yield* SqliteClient.SqliteClient;
  }),
);

/**
 * The authority database in the SQLite storage of a Durable Object, backed
 * directly by `@effect/sql-sqlite-do`. Imports nothing from Bun so Wrangler
 * bundles it cleanly for `workerd`.
 */
export function DatabaseDurableObject(storage: DurableObjectStorage) {
  return Layer.merge(DatabaseFromSqlite, WakeLocal).pipe(
    Layer.provide(SqliteClient.layer({ storage })),
  );
}
