import type { DrizzleDatabase } from '@repo/sync/service/database';
import { migrate } from 'drizzle-orm/effect-sqlite-do/migrator';

/**
 * Runs the migrations of one package. Each package keeps its own
 * `repo/migrations/`, a `repo/migrations.ts` that imports each
 * `migration.sql` as text, and its own migrations table. A Worker has no file
 * system, so the SQL comes in the bundle, not from a folder. The Durable
 * Object and `bun:sqlite` drivers share one session type, so one migrator
 * serves both. It takes no lock: one object holds the database, and it
 * migrates before its first request.
 */
export function migratePackage(
  db: DrizzleDatabase,
  name: string,
  migrations: Readonly<Record<string, string>>,
) {
  return migrate(db, { migrations: { ...migrations }, migrationsTable: `__migrations_${name}` });
}
