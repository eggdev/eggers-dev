import { chatContract } from '@repo/chat/contract/chat';
import { migrations } from '@repo/chat/repo/migrations';
import {
  askPublicRoute,
  askStudioRoute,
  readModelSpendRoute,
  readPublicChatRoute,
} from '@repo/chat/runtime/routes.server';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { migratePackage } from '@repo/sync/service/migrations';
import { serverPackage } from '@repo/sync/service/server-package.server';

/** Runs the migrations of the chat table. drizzle-kit writes them. */
export function migrateChat(db: DrizzleDatabase) {
  return migratePackage(db, 'chat', migrations);
}

/**
 * The server half of the chat package: its HTTP routes, and the migration of
 * its one table, the count of each day's questions. It has no command, since
 * a chat answer changes nothing in the information. The server app lists it
 * in `packages`.
 */
export const chatServer = serverPackage(chatContract, {
  changes: [],
  routes: [askPublicRoute, readPublicChatRoute, askStudioRoute, readModelSpendRoute],
  migrate: migrateChat,
});
