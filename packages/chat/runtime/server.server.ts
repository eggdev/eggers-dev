import * as Chat from '@repo/chat/contract/chat';
import { migrations } from '@repo/chat/repo/migrations';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as VisitorsRoutesServer from '@repo/chat/runtime/visitors-routes.server';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';
import * as ServerPackageServer from '@repo/sync/service/server-package.server';

/** Runs the migrations of the chat tables. */
export function migrateChat(db: SqlDatabase) {
  return Migrations.migratePackage(db, 'chat', migrations);
}

/**
 * The server half of the chat package: its HTTP routes, and the migration of
 * its tables. It has no command, since a chat answer changes nothing in the
 * synced bank. The server app lists it in `packages`.
 */
export const chatServer = ServerPackageServer.serverPackage(Chat.chatContract, {
  changes: [],
  routes: [
    RoutesServer.askPublicRoute,
    RoutesServer.readPublicChatRoute,
    RoutesServer.askStudioRoute,
    RoutesServer.readModelSpendRoute,
    VisitorsRoutesServer.queryVisitorsRoute,
    VisitorsRoutesServer.markVisitorOwnerRoute,
  ],
  migrate: migrateChat,
});
