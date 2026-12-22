import migration1 from '@repo/chat/repo/migrations/0001_init.sql';
import type { BundledMigration } from '@repo/sync/service/migrations';

export const migrations: ReadonlyArray<BundledMigration> = [
  { name: '0001_init', legacyName: '20261201022858_init', sql: migration1 },
];
