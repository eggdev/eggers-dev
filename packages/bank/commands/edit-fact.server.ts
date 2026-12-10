import { isStatsFact } from '@repo/bank/contract/agent-stats';
import { editFact } from '@repo/bank/contract/bank';
import { queueTechnologies } from '@repo/bank/jobs/find-technologies';
import { factChange, factToRecord, factToRow, findFact, saveFact } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes the sentence of a fact, and its tier when the input names one, and
 * asks for a search of the project's technologies when the sentence changed.
 * A fact that the agent stats keep is refused.
 */
export const editFactServer = serverChange(editFact, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const stored = yield* findFact(db, actor.organizationId, input.id);
      if (!stored) {
        return yield* refuse('not-found', 'This fact is not in your bank.');
      }
      if (isStatsFact(stored)) {
        return yield* refuse(
          'invalid-value',
          'Your agent stats keep this fact up to date, so its numbers are not edited by hand. Mark it Private, or delete it.',
        );
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const current = factToRecord(stored);
      const next = {
        ...current,
        text: input.text,
        tier: input.tier ?? current.tier ?? '',
        updatedAt: now,
      };
      const saved = yield* saveFact(db, factToRow(next, actor.organizationId));
      if (next.text !== stored.text) {
        yield* queueTechnologies(db, actor.organizationId, next.projectId);
      }
      return [factChange(saved)];
    }),
});
