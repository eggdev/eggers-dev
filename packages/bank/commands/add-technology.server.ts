import * as Bank from '@repo/bank/contract/bank';
import * as Technologies from '@repo/bank/contract/technologies';
import * as TechnologyCommands from '@repo/bank/contract/technology-commands';
import * as BankRepo from '@repo/bank/repo/bank';
import * as TechnologyRepo from '@repo/bank/repo/technologies';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes a technology that the owner typed on a project, as confirmed. A
 * catalog technology takes its catalog name. A technology the project holds
 * already, suggested or dismissed, becomes confirmed and keeps its passage.
 * A name with no letter or digit, or a key that is not the key of the name,
 * is refused.
 */
export const addTechnologyServer = serverChange(TechnologyCommands.addTechnology, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      if (!(yield* BankRepo.findProject(db, organizationId, input.projectId))) {
        return yield* refuse('not-found', 'The project of this technology is not in your bank.');
      }
      const technology = Technologies.technologyOf(input.name);
      if (!technology || technology.key !== input.key) {
        return yield* refuse('invalid-value', 'Type the name of a technology, such as Next.js.');
      }
      const id = Bank.technologyIdOf(input.projectId, technology.key);
      const at = new Date(yield* Clock.currentTimeMillis);
      const current = yield* TechnologyRepo.findTechnology(db, organizationId, id);
      const row = current
        ? { ...current, status: 'confirmed' as const, source: 'owner' as const, updatedAt: at }
        : {
            id,
            organizationId,
            projectId: input.projectId,
            key: technology.key,
            name: technology.name,
            status: 'confirmed' as const,
            source: 'owner' as const,
            evidence: '',
            createdAt: at,
            updatedAt: at,
          };
      return [TechnologyRepo.technologyChange(yield* TechnologyRepo.saveTechnology(db, row))];
    }),
});
