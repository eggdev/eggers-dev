import * as Contract from '@repo/references/contract/references';
import * as Sanitize from '@repo/references/contract/sanitize';
import * as ReferencesRepo from '@repo/references/repo/references';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Adds one work reference with validated private email. Owner only. */
export const addReferenceServer = serverChange(Contract.addReference, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const checked = Sanitize.validateReferenceFields({
        name: input.name,
        title: input.title,
        employer: input.employer,
        email: input.email,
      });
      if (!checked.ok) {
        return yield* refuse('invalid-value', checked.problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const saved = yield* ReferencesRepo.saveReference(db, {
        id: input.id,
        organizationId: actor.organizationId,
        name: checked.value.name,
        title: checked.value.title,
        employer: checked.value.employer,
        email: checked.value.email,
        sortOrder: input.sortOrder ?? 0,
        createdAt: now,
        updatedAt: now,
      });
      return [ReferencesRepo.toChange(saved)];
    }),
});
