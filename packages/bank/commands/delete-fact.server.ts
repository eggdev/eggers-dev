import { deleteFact } from '@repo/bank/contract/bank';
import { queueTechnologies } from '@repo/bank/jobs/find-technologies';
import { deleteFactRow, factRemoval } from '@repo/bank/repo/bank';
import { deleteSuggestionsOfFact, suggestionRemoval } from '@repo/bank/repo/suggestions';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Deletes one fact. A fact that is gone already changes nothing. A fact with
 * text asks for a search of the project's technologies, so a suggestion
 * whose words left with it goes too. Its suggestion of wording goes with it.
 */
export const deleteFactServer = serverChange(deleteFact, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const rows = yield* deleteFactRow(db, actor.organizationId, input.id);
      for (const row of rows.filter((fact) => fact.text.trim() !== '')) {
        yield* queueTechnologies(db, actor.organizationId, row.projectId);
      }
      const suggestions = yield* deleteSuggestionsOfFact(db, actor.organizationId, input.id);
      return [...rows.map(factRemoval), ...suggestions.map(suggestionRemoval)];
    }),
});
