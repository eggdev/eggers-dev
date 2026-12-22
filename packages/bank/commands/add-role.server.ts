import * as Bank from '@repo/bank/contract/bank';
import * as Checks from '@repo/bank/contract/checks';
import * as BankRepo from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes a new role in the actor's organization. The server checks the
 * dates and the website with the checks that the studio runs, and stores
 * the website of a job as its origin, and of a side project as its whole
 * link. A repeat of the same run writes the same
 * role, since the pool stamped its ID.
 */
export const addRoleServer = serverChange(Bank.addRole, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const dates = { start: input.start ?? '', end: input.end ?? '' };
      const problem = Checks.datesProblem(dates);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const kind = input.kind ?? 'job';
      const typedWebsite = input.website ?? '';
      const websiteProblem = Checks.roleWebsiteProblem(typedWebsite, kind);
      const website = Checks.roleWebsiteOf(typedWebsite, kind);
      if (websiteProblem || website === undefined) {
        return yield* refuse('invalid-value', websiteProblem ?? Checks.notAWebsiteFor(kind));
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const role = {
        id: input.id,
        kind,
        employer: input.employer ?? '',
        website,
        title: input.title ?? '',
        standardTitle: input.standardTitle ?? '',
        location: input.location ?? '',
        legalName: input.legalName ?? '',
        resumeRole: input.resumeRole ?? '',
        ...dates,
        private: input.private ?? false,
        createdAt: now,
        updatedAt: now,
      };
      return [
        BankRepo.roleChange(
          yield* BankRepo.saveRole(db, BankRepo.roleToRow(role, actor.organizationId)),
        ),
      ];
    }),
});
