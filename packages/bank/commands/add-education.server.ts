import * as Checks from '@repo/bank/contract/checks';
import * as Credentials from '@repo/bank/contract/credentials';
import * as CredentialRepo from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Writes a new school. The server checks the months with the check that the studio runs. */
export const addEducationServer = serverChange(Credentials.addEducation, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const dates = { start: input.start ?? '', end: input.end ?? '' };
      const problem = Checks.datesProblem(dates);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const school = {
        id: input.id,
        school: input.school ?? '',
        degree: input.degree ?? '',
        field: input.field ?? '',
        ...dates,
        honors: input.honors ?? '',
        private: input.private ?? false,
        createdAt: now,
        updatedAt: now,
      };
      return [
        CredentialRepo.educationChange(
          yield* CredentialRepo.saveEducation(
            db,
            CredentialRepo.educationToRow(school, actor.organizationId),
          ),
        ),
      ];
    }),
});
