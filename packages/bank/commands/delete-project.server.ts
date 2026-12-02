import { deleteProject } from '@repo/bank/contract/bank';
import { deleteFactsOf, deleteProjects, factRemoval, projectRemoval } from '@repo/bank/repo/bank';
import { deleteSuggestionsOf, suggestionRemoval } from '@repo/bank/repo/suggestions';
import { deleteTechnologiesOf, technologyRemoval } from '@repo/bank/repo/technologies';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Deletes a project with each of its facts, technologies and suggestions, in one transaction. A project
 * that is gone already changes nothing.
 */
export const deleteProjectServer = serverChange(deleteProject, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const facts = yield* deleteFactsOf(db, actor.organizationId, [input.id]);
      const technologies = yield* deleteTechnologiesOf(db, actor.organizationId, [input.id]);
      const suggestions = yield* deleteSuggestionsOf(db, actor.organizationId, [input.id]);
      const projects = yield* deleteProjects(db, actor.organizationId, [input.id]);
      return [
        ...facts.map(factRemoval),
        ...technologies.map(technologyRemoval),
        ...suggestions.map(suggestionRemoval),
        ...projects.map(projectRemoval),
      ];
    }),
});
