import * as Contract from '@repo/references/contract/references';
import * as ReferencesRepo from '@repo/references/repo/references';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Removes one work reference from the organization. Owner only. */
export const removeReferenceServer = serverChange(Contract.removeReference, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const current = yield* ReferencesRepo.findReference(db, actor.organizationId, input.id);
      if (!current) {
        return [];
      }
      yield* ReferencesRepo.deleteReference(db, actor.organizationId, input.id);
      return [ReferencesRepo.toDeleteChange(current)];
    }),
});
