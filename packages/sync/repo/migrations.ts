import init from '@repo/sync/repo/migrations/0001_init.sql';
import type { BundledMigration } from '@repo/sync/service/migrations';

/**
 * Bundled SQL migrations of the sync engine. `legacyName` bridges existing
 * Drizzle `__migrations_sync` journals without re-running applied SQL.
 */
export const migrations: ReadonlyArray<BundledMigration> = [
  { name: '0001_init', legacyName: '20261201022428_init', sql: init },
];
