import { moveTechnology } from '@repo/bank/commands/technology-status.server';
import * as TechnologyCommands from '@repo/bank/contract/technology-commands';
import { serverChange } from '@repo/sync/commands/server-change.server';

/** Confirms a suggested technology, so it counts. Any other state stays. */
export const confirmTechnologyServer = serverChange(TechnologyCommands.confirmTechnology, {
  run: (input, { db, actor }) =>
    moveTechnology(db, actor.organizationId, input.id, 'suggested', 'confirmed'),
});
