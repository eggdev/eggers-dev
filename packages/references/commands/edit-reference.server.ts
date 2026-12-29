import * as Contract from '@repo/references/contract/references';
import * as Sanitize from '@repo/references/contract/sanitize';
import * as ReferencesRepo from '@repo/references/repo/references';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Updates one work reference. Omitted fields keep their stored values. Owner only. */
export const editReferenceServer = serverChange(Contract.editReference, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* ReferencesRepo.findReference(db, actor.organizationId, input.id);
      if (!current) {
        return yield* refuse('not-found', 'This reference is not in your list.');
      }
      const checked = Sanitize.validateReferenceFields({
        name: input.name ?? current.name,
        title: input.title ?? current.title,
        employer: input.employer ?? current.employer,
        email: input.email ?? current.email,
      });
      if (!checked.ok) {
        return yield* refuse('invalid-value', checked.problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const saved = yield* ReferencesRepo.saveReference(db, {
        ...current,
        name: checked.value.name,
        title: checked.value.title,
        employer: checked.value.employer,
        email: checked.value.email,
        sortOrder: input.sortOrder ?? current.sortOrder,
        updatedAt: now,
      });
      return [ReferencesRepo.toChange(saved)];
    }),
});
