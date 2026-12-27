import * as Checks from '@repo/bank/contract/checks';
import * as Credentials from '@repo/bank/contract/credentials';
import * as CredentialRepo from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes a new certification. The server checks the year, the month and the
 * link with the checks that the studio runs, and stores the link whole.
 */
export const addCertificationServer = serverChange(Credentials.addCertification, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const year = input.year ?? '';
      const expires = input.expires ?? '';
      const problem = Checks.yearProblem(year) ?? Checks.monthProblem(expires);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const link = Checks.linkOf(input.link ?? '');
      if (link === undefined) {
        return yield* refuse('invalid-value', Checks.notALink);
      }
      const lengthProblem = Checks.linkLengthProblem(link);
      if (lengthProblem) {
        return yield* refuse('invalid-value', lengthProblem);
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const certification = {
        id: input.id,
        name: input.name ?? '',
        issuer: input.issuer ?? '',
        year,
        expires,
        link,
        private: input.private ?? false,
        createdAt: now,
        updatedAt: now,
      };
      const row = CredentialRepo.certificationToRow(certification, actor.organizationId);
      return [CredentialRepo.certificationChange(yield* CredentialRepo.saveCertification(db, row))];
    }),
});
