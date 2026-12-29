import * as Contract from '@repo/references/contract/references';
import * as RequestsRepo from '@repo/references/repo/requests';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Updates the status of a queued introduction request (pending, approved, sent, declined). Owner only. */
export const setIntroStatusServer = serverChange(Contract.setIntroStatus, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const now = new Date(yield* Clock.currentTimeMillis);
      const updated = yield* RequestsRepo.updateIntroRequestStatus(
        db,
        actor.organizationId,
        input.id,
        input.status,
        now,
      );
      if (!updated) {
        return yield* refuse('not-found', 'This introduction request was not found.');
      }
      return [RequestsRepo.toIntroChange(updated)];
    }),
});
