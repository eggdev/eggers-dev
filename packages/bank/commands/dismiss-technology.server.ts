import { moveTechnology } from '@repo/bank/commands/technology-status.server';
import * as TechnologyCommands from '@repo/bank/contract/technology-commands';
import { serverChange } from '@repo/sync/commands/server-change.server';

/** Dismisses a suggested technology. The bank remembers it, so the server never suggests it again. */
export const dismissTechnologyServer = serverChange(TechnologyCommands.dismissTechnology, {
  run: (input, { db, actor }) =>
    moveTechnology(db, actor.organizationId, input.id, 'suggested', 'dismissed'),
});
