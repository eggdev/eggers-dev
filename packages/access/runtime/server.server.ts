import { createSpaceServer } from '@repo/access/commands/create-space.server';
import { joinSpaceServer } from '@repo/access/commands/join-space.server';
import { leaveSpaceServer } from '@repo/access/commands/leave-space.server';
import * as Access from '@repo/access/contract/access';
import { migrations } from '@repo/access/repo/migrations';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';
import * as ServerPackageServer from '@repo/sync/service/server-package.server';

/** Runs the bundled SQL migrations of the access tables. */
export function migrateAccess(db: SqlDatabase) {
  return Migrations.migratePackage(db, 'access', migrations);
}

/**
 * The server half of the access package: the server change of each command and
 * its migrations. A command with no server change here does not compile. The
 * server app lists it in `packages`.
 */
export const accessServer = ServerPackageServer.serverPackage(Access.accessContract, {
  changes: [createSpaceServer, joinSpaceServer, leaveSpaceServer],
  migrate: migrateAccess,
});
