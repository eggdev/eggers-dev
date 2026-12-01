import { SqliteClient } from '@effect/sql-sqlite-bun';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import * as BunDrizzle from 'drizzle-orm/effect-sqlite-bun';
import { Effect, Layer } from 'effect';

/**
 * The authority database in a SQLite file, for the API under Bun. It is the
 * same engine and the same type as the Durable Object, so each repo runs on
 * it unchanged. The API runs as one process over the file.
 */
export function DatabaseSqliteFile(filename: string) {
  return Layer.merge(
    Layer.effect(Database)(
      // The `bun:sqlite` driver types its session apart from the Durable Object
      // driver, but both run the same SQLite statements.
      Effect.map(BunDrizzle.makeWithDefaults(), (db): DrizzleDatabase => db),
    ),
    WakeLocal,
  ).pipe(Layer.provide(SqliteClient.layer({ filename })));
}
