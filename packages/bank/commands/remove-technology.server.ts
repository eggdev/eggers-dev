import { moveTechnology } from '@repo/bank/commands/technology-status.server';
import { removeTechnology } from '@repo/bank/contract/technology-commands';
import { serverChange } from '@repo/sync/commands/server-change.server';

/** Removes a confirmed technology. It stays as dismissed, so the server does not suggest it again. */
export const removeTechnologyServer = serverChange(removeTechnology, {
  run: (input, { db, actor }) =>
    moveTechnology(db, actor.organizationId, input.id, 'confirmed', 'dismissed'),
});
