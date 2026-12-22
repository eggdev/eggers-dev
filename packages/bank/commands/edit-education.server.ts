import * as Checks from '@repo/bank/contract/checks';
import * as Credentials from '@repo/bank/contract/credentials';
import * as CredentialRepo from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Writes the fields of a school that the input names. The months that result must hold an end on or after the start. */
export const editEducationServer = serverChange(Credentials.editEducation, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const stored = yield* CredentialRepo.findEducation(db, actor.organizationId, input.id);
      if (!stored) {
        return yield* refuse('not-found', 'This school is not in your bank.');
      }
      const current = CredentialRepo.educationToRecord(stored);
      const next = {
        ...current,
        school: input.school ?? current.school,
        degree: input.degree ?? current.degree,
        field: input.field ?? current.field,
        start: input.start ?? current.start,
        end: input.end ?? current.end,
        honors: input.honors ?? current.honors,
      };
      const problem = Checks.datesProblem(next);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const row = CredentialRepo.educationToRow({ ...next, updatedAt: now }, actor.organizationId);
      return [CredentialRepo.educationChange(yield* CredentialRepo.saveEducation(db, row))];
    }),
});
