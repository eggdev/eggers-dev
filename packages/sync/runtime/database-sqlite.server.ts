import { SqliteClient } from '@effect/sql-sqlite-bun';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import * as Database2 from '@repo/sync/service/database';
import { Effect, Layer } from 'effect';

const DatabaseFromSqlite = Layer.effect(Database2.Database)(
  Effect.gen(function* () {
    return yield* SqliteClient.SqliteClient;
  }),
);

/**
 * Local SQLite database backed by `bun:sqlite` through `@effect/sql-sqlite-bun`
 * for tests and local tools. Kept separate from `database.server.ts` so the
 * Cloudflare Worker bundle never imports Bun modules.
 */
export function DatabaseSqlite(filename = ':memory:') {
  return Layer.merge(DatabaseFromSqlite, WakeLocal).pipe(
    Layer.provide(SqliteClient.layer({ filename })),
  );
}
