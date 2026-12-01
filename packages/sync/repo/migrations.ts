import init from '@repo/sync/repo/migrations/20261201022428_init/migration.sql';

/**
 * Each migration of the package as text, by the name of its folder. A Worker
 * has no file system, so the bundle carries the SQL. check-db holds that this
 * file imports each folder of `repo/migrations/`.
 */
export const migrations = { '20261201022428_init': init };
