import migration1 from '@repo/chat/repo/migrations/0001_init.sql';
import migration2 from '@repo/chat/repo/migrations/0002_visitor_conversations.sql';
import migration3 from '@repo/chat/repo/migrations/0003_visitor_context_and_owner.sql';
import type { BundledMigration } from '@repo/sync/service/migrations';

export const migrations: ReadonlyArray<BundledMigration> = [
  { name: '0001_init', legacyName: '20261201022858_init', sql: migration1 },
  { name: '0002_visitor_conversations', sql: migration2 },
  { name: '0003_visitor_context_and_owner', sql: migration3 },
];
