import { addRole } from '@repo/bank/contract/bank';
import { datesProblem, notAWebsite, websiteOf } from '@repo/bank/contract/checks';
import { roleChange, roleToRow, saveRole } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes a new role in the actor's organization. The server checks the
 * dates and the website with the checks that the studio runs, and stores
 * the website as its origin. A repeat of the same run writes the same
 * role, since the pool stamped its ID.
 */
export const addRoleServer = serverChange(addRole, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const dates = { start: input.start ?? '', end: input.end ?? '' };
      const problem = datesProblem(dates);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const website = websiteOf(input.website ?? '');
      if (website === undefined) {
        return yield* refuse('invalid-value', notAWebsite);
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const role = {
        id: input.id,
        kind: input.kind ?? 'job',
        employer: input.employer ?? '',
        website,
        title: input.title ?? '',
        standardTitle: input.standardTitle ?? '',
        location: input.location ?? '',
        legalName: input.legalName ?? '',
        ...dates,
        private: input.private ?? false,
        createdAt: now,
        updatedAt: now,
      };
      return [roleChange(yield* saveRole(db, roleToRow(role, actor.organizationId)))];
    }),
});
