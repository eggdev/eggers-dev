import type { BundledMigration } from '@repo/sync/service/migrations';
import init from '@repo/writing/repo/migrations/0001_post.sql';

export const migrations: ReadonlyArray<BundledMigration> = [{ name: '0001_post', sql: init }];
