import { editFact } from '@repo/bank/contract/bank';
import { queueTechnologies } from '@repo/bank/jobs/find-technologies';
import { factChange, factToRecord, factToRow, findFact, saveFact } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Writes the sentence of a fact, and asks for a search of the project's technologies. */
export const editFactServer = serverChange(editFact, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const stored = yield* findFact(db, actor.organizationId, input.id);
      if (!stored) {
        return yield* refuse('not-found', 'This fact is not in your bank.');
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const next = { ...factToRecord(stored), text: input.text, updatedAt: now };
      const saved = yield* saveFact(db, factToRow(next, actor.organizationId));
      if (next.text !== stored.text) {
        yield* queueTechnologies(db, actor.organizationId, next.projectId);
      }
      return [factChange(saved)];
    }),
});
