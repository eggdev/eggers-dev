import type { DrizzleDatabase } from '@repo/sync/service/database';
import { sql } from 'drizzle-orm';

/**
 * Makes the database skip each insert into `table`, with a trigger that
 * ignores the row. The statement succeeds and returns no row, so a test can
 * prove that a repo fails instead of returning its input.
 */
export function skipWrites(db: DrizzleDatabase, table: string) {
  return db.run(
    sql.raw(
      `create trigger skip_${table} before insert on ${table} begin select raise(ignore); end`,
    ),
  );
}
