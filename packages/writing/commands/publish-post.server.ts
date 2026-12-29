import { serverChange } from '@repo/sync/commands/server-change.server';
import { changePublication } from '@repo/writing/commands/publication.server';
import * as Contract from '@repo/writing/contract/writing';

export const publishPostServer = serverChange(Contract.publishPost, {
  run: (input, context) => changePublication(input, context, true),
});
