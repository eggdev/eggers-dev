import { deleteRole } from '@repo/bank/contract/bank';
import {
  deleteFactsOf,
  deleteProjects,
  deleteRoles,
  factRemoval,
  projectIdsOf,
  projectRemoval,
  roleRemoval,
} from '@repo/bank/repo/bank';
import { deleteSuggestionsOf, suggestionRemoval } from '@repo/bank/repo/suggestions';
import { deleteTechnologiesOf, technologyRemoval } from '@repo/bank/repo/technologies';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Deletes a role, each of its projects, and each fact, technology and suggestion of those projects, in
 * one transaction. Each client gets a delete for each record. A role that
 * is gone already changes nothing.
 */
export const deleteRoleServer = serverChange(deleteRole, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const projectIds = yield* projectIdsOf(db, organizationId, input.id);
      const facts = yield* deleteFactsOf(db, organizationId, projectIds);
      const technologies = yield* deleteTechnologiesOf(db, organizationId, projectIds);
      const suggestions = yield* deleteSuggestionsOf(db, organizationId, projectIds);
      const projects = yield* deleteProjects(db, organizationId, projectIds);
      const roles = yield* deleteRoles(db, organizationId, [input.id]);
      return [
        ...facts.map(factRemoval),
        ...technologies.map(technologyRemoval),
        ...suggestions.map(suggestionRemoval),
        ...projects.map(projectRemoval),
        ...roles.map(roleRemoval),
      ];
    }),
});
