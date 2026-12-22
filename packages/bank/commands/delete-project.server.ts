import * as Bank from '@repo/bank/contract/bank';
import * as BankRepo from '@repo/bank/repo/bank';
import * as SuggestionRepo from '@repo/bank/repo/suggestions';
import * as TechnologyRepo from '@repo/bank/repo/technologies';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Deletes a project with each of its facts, technologies and suggestions, in one transaction. A project
 * that is gone already changes nothing.
 */
export const deleteProjectServer = serverChange(Bank.deleteProject, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const facts = yield* BankRepo.deleteFactsOf(db, actor.organizationId, [input.id]);
      const technologies = yield* TechnologyRepo.deleteTechnologiesOf(db, actor.organizationId, [
        input.id,
      ]);
      const suggestions = yield* SuggestionRepo.deleteSuggestionsOf(db, actor.organizationId, [
        input.id,
      ]);
      const projects = yield* BankRepo.deleteProjects(db, actor.organizationId, [input.id]);
      return [
        ...facts.map(BankRepo.factRemoval),
        ...technologies.map(TechnologyRepo.technologyRemoval),
        ...suggestions.map(SuggestionRepo.suggestionRemoval),
        ...projects.map(BankRepo.projectRemoval),
      ];
    }),
});
