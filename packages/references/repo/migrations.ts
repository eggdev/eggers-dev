import migration1 from '@repo/references/repo/migrations/0001_init.sql';
import type { BundledMigration } from '@repo/sync/service/migrations';

export const migrations: ReadonlyArray<BundledMigration> = [{ name: '0001_init', sql: migration1 }];
