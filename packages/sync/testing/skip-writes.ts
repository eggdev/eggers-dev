import type { SqlDatabase } from '@repo/sync/service/database';

/**
 * Installs a trigger that skips every insert into `table` so a test can prove
 * that a repo fails instead of returning its input when no row is stored.
 */
export function skipWrites(db: SqlDatabase, table: string) {
  return db.unsafe(
    `CREATE TRIGGER skip_${table} BEFORE INSERT ON ${table} BEGIN SELECT RAISE(IGNORE); END`,
  );
}
