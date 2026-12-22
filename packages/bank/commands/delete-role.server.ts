import * as Bank from '@repo/bank/contract/bank';
import * as BankRepo from '@repo/bank/repo/bank';
import * as SuggestionRepo from '@repo/bank/repo/suggestions';
import * as TechnologyRepo from '@repo/bank/repo/technologies';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Deletes a role, each of its projects, and each fact, technology and suggestion of those projects, in
 * one transaction. Each client gets a delete for each record. A role that
 * is gone already changes nothing.
 */
export const deleteRoleServer = serverChange(Bank.deleteRole, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const projectIds = yield* BankRepo.projectIdsOf(db, organizationId, input.id);
      const facts = yield* BankRepo.deleteFactsOf(db, organizationId, projectIds);
      const technologies = yield* TechnologyRepo.deleteTechnologiesOf(
        db,
        organizationId,
        projectIds,
      );
      const suggestions = yield* SuggestionRepo.deleteSuggestionsOf(db, organizationId, projectIds);
      const projects = yield* BankRepo.deleteProjects(db, organizationId, projectIds);
      const roles = yield* BankRepo.deleteRoles(db, organizationId, [input.id]);
      return [
        ...facts.map(BankRepo.factRemoval),
        ...technologies.map(TechnologyRepo.technologyRemoval),
        ...suggestions.map(SuggestionRepo.suggestionRemoval),
        ...projects.map(BankRepo.projectRemoval),
        ...roles.map(BankRepo.roleRemoval),
      ];
    }),
});
