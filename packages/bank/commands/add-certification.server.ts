import { linkOf, monthProblem, notALink, yearProblem } from '@repo/bank/contract/checks';
import { addCertification } from '@repo/bank/contract/credentials';
import {
  certificationChange,
  certificationToRow,
  saveCertification,
} from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes a new certification. The server checks the year, the month and the
 * link with the checks that the studio runs, and stores the link whole.
 */
export const addCertificationServer = serverChange(addCertification, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const year = input.year ?? '';
      const expires = input.expires ?? '';
      const problem = yearProblem(year) ?? monthProblem(expires);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const link = linkOf(input.link ?? '');
      if (link === undefined) {
        return yield* refuse('invalid-value', notALink);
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
      const row = certificationToRow(certification, actor.organizationId);
      return [certificationChange(yield* saveCertification(db, row))];
    }),
});
