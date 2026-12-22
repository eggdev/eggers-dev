import { migrations } from '@repo/sync/repo/migrations';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';

/** Runs the migrations of the event log. */
export function migrateSync(db: SqlDatabase) {
  return Migrations.migratePackage(db, 'sync', migrations);
}
