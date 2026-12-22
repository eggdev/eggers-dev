import * as Bank from '@repo/bank/contract/bank';
import * as FindTechnologies from '@repo/bank/jobs/find-technologies';
import * as BankRepo from '@repo/bank/repo/bank';
import * as SuggestionRepo from '@repo/bank/repo/suggestions';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Deletes one fact. A fact that is gone already changes nothing. A fact with
 * text asks for a search of the project's technologies, so a suggestion
 * whose words left with it goes too. Its suggestion of wording goes with it.
 */
export const deleteFactServer = serverChange(Bank.deleteFact, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const rows = yield* BankRepo.deleteFactRow(db, actor.organizationId, input.id);
      for (const row of rows.filter((fact) => fact.text.trim() !== '')) {
        yield* FindTechnologies.queueTechnologies(db, actor.organizationId, row.projectId);
      }
      const suggestions = yield* SuggestionRepo.deleteSuggestionsOfFact(
        db,
        actor.organizationId,
        input.id,
      );
      return [
        ...rows.map(BankRepo.factRemoval),
        ...suggestions.map(SuggestionRepo.suggestionRemoval),
      ];
    }),
});
