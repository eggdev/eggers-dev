import { deleteProject } from '@repo/bank/contract/bank';
import { deleteFactsOf, deleteProjects, factRemoval, projectRemoval } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Deletes a project and each of its facts, in one transaction. A project
 * that is gone already changes nothing.
 */
export const deleteProjectServer = serverChange(deleteProject, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const facts = yield* deleteFactsOf(db, actor.organizationId, [input.id]);
      const projects = yield* deleteProjects(db, actor.organizationId, [input.id]);
      return [...facts.map(factRemoval), ...projects.map(projectRemoval)];
    }),
});
