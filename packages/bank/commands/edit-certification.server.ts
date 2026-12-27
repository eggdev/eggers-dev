import * as Checks from '@repo/bank/contract/checks';
import * as Credentials from '@repo/bank/contract/credentials';
import * as CredentialRepo from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Writes the fields of a certification that the input names, with the checks of a new one. */
export const editCertificationServer = serverChange(Credentials.editCertification, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const stored = yield* CredentialRepo.findCertification(db, actor.organizationId, input.id);
      if (!stored) {
        return yield* refuse('not-found', 'This certification is not in your bank.');
      }
      const current = CredentialRepo.certificationToRecord(stored);
      const year = input.year ?? current.year;
      const expires = input.expires ?? current.expires;
      const problem = Checks.yearProblem(year) ?? Checks.monthProblem(expires);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const link = Checks.linkOf(input.link ?? current.link);
      if (link === undefined) {
        return yield* refuse('invalid-value', Checks.notALink);
      }
      const lengthProblem = Checks.linkLengthProblem(link);
      if (lengthProblem) {
        return yield* refuse('invalid-value', lengthProblem);
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const next = {
        ...current,
        name: input.name ?? current.name,
        issuer: input.issuer ?? current.issuer,
        year,
        expires,
        link,
        updatedAt: now,
      };
      return [
        CredentialRepo.certificationChange(
          yield* CredentialRepo.saveCertification(
            db,
            CredentialRepo.certificationToRow(next, actor.organizationId),
          ),
        ),
      ];
    }),
});
