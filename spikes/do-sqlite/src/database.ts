import { migrate } from 'drizzle-orm/effect-sqlite-do/migrator';
import type {
  EffectSQLiteDoQueryEffectHKT,
  EffectSQLiteDoRunResult,
} from 'drizzle-orm/effect-sqlite-do/session';
import type { SQLiteEffectDatabase } from 'drizzle-orm/sqlite-core/effect';
import { Context } from 'effect';

import { migrations } from './migrations';

/**
 * The authority database, as Drizzle sees it. The Durable Object driver
 * (production and `wrangler dev`) and the `bun:sqlite` driver (unit tests)
 * both give this type, so each repo is written once.
 */
export type DrizzleDatabase = SQLiteEffectDatabase<
  EffectSQLiteDoQueryEffectHKT,
  EffectSQLiteDoRunResult
>;

export class Database extends Context.Service<Database, DrizzleDatabase>()('spike/Database') {}

/** Runs the migrations of the bundle. One migrator serves both drivers. */
export const migrateAll = (db: DrizzleDatabase) =>
  migrate(db, { migrations, migrationsTable: '__migrations_spike' });
