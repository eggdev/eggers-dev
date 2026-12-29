import type { SqlDatabase } from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';
import * as ServerPackage from '@repo/sync/service/server-package.server';
import { publishPostServer } from '@repo/writing/commands/publish-post.server';
import { savePostServer } from '@repo/writing/commands/save-post.server';
import { unpublishPostServer } from '@repo/writing/commands/unpublish-post.server';
import * as Contract from '@repo/writing/contract/writing';
import { migrations } from '@repo/writing/repo/migrations';
import { writingRoutes } from '@repo/writing/runtime/routes.server';

/** Runs the SQL migrations of the writing tables. */
function migrateWriting(db: SqlDatabase) {
  return Migrations.migratePackage(db, 'writing', migrations);
}

/**
 * The server half of the writing package: the server change of each command, its
 * jobs, its HTTP routes and its migrations. A command with no server change here, or a
 * declared job or route with no code, does not compile. The server app lists it in
 * `packages`.
 */
export const writingServer = ServerPackage.serverPackage(Contract.writingContract, {
  changes: [savePostServer, publishPostServer, unpublishPostServer],
  jobs: [],
  routes: writingRoutes,
  migrate: migrateWriting,
});
