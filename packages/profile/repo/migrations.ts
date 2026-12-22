import migration1 from '@repo/profile/repo/migrations/0001_init.sql';
import migration2 from '@repo/profile/repo/migrations/0002_odd_thunderbolt_ross.sql';
import type { BundledMigration } from '@repo/sync/service/migrations';

export const migrations: ReadonlyArray<BundledMigration> = [
  { name: '0001_init', legacyName: '20261201022859_init', sql: migration1 },
  {
    name: '0002_odd_thunderbolt_ross',
    legacyName: '20261218004831_odd_thunderbolt_ross',
    sql: migration2,
  },
];
