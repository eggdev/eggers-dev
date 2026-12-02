import { linkOf, monthProblem, notALink, yearProblem } from '@repo/bank/contract/checks';
import { editCertification } from '@repo/bank/contract/credentials';
import {
  certificationChange,
  certificationToRecord,
  certificationToRow,
  findCertification,
  saveCertification,
} from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Writes the fields of a certification that the input names, with the checks of a new one. */
export const editCertificationServer = serverChange(editCertification, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const stored = yield* findCertification(db, actor.organizationId, input.id);
      if (!stored) {
        return yield* refuse('not-found', 'This certification is not in your bank.');
      }
      const current = certificationToRecord(stored);
      const year = input.year ?? current.year;
      const expires = input.expires ?? current.expires;
      const problem = yearProblem(year) ?? monthProblem(expires);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const link = linkOf(input.link ?? current.link);
      if (link === undefined) {
        return yield* refuse('invalid-value', notALink);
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
        certificationChange(
          yield* saveCertification(db, certificationToRow(next, actor.organizationId)),
        ),
      ];
    }),
});
