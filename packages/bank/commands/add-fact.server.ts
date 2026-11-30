import { addFact } from '@repo/bank/contract/bank';
import { factChange, factToRow, findProject, saveFact } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Writes a new fact in a project of the actor's organization. A project that does not exist is refused. */
export const addFactServer = serverChange(addFact, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      if (!(yield* findProject(db, actor.organizationId, input.projectId))) {
        return yield* refuse('not-found', 'The project of this fact is not in your bank.');
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const fact = {
        id: input.id,
        projectId: input.projectId,
        text: input.text ?? '',
        private: false,
        createdAt: now,
        updatedAt: now,
      };
      return [factChange(yield* saveFact(db, factToRow(fact, actor.organizationId)))];
    }),
});
