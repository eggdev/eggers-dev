import { isStatsFactId } from '@repo/bank/contract/agent-stats';
import { addFact } from '@repo/bank/contract/bank';
import { queueTechnologies } from '@repo/bank/jobs/find-technologies';
import { factChange, factToRow, findProject, saveFact } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes a new fact in a project of the actor's organization. A project that
 * does not exist is refused. A fact with text asks for a search of the
 * project's technologies. An ID that the agent stats use is refused, so
 * no add takes over one of their facts.
 */
export const addFactServer = serverChange(addFact, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      if (isStatsFactId(input.id)) {
        return yield* refuse('invalid-value', 'This ID belongs to your agent stats.');
      }
      if (!(yield* findProject(db, actor.organizationId, input.projectId))) {
        return yield* refuse('not-found', 'The project of this fact is not in your bank.');
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const fact = {
        id: input.id,
        projectId: input.projectId,
        text: input.text ?? '',
        tier: input.tier ?? '',
        private: input.private ?? false,
        createdAt: now,
        updatedAt: now,
      };
      const saved = yield* saveFact(db, factToRow(fact, actor.organizationId));
      if (fact.text.trim() !== '') {
        yield* queueTechnologies(db, actor.organizationId, fact.projectId);
      }
      return [factChange(saved)];
    }),
});
