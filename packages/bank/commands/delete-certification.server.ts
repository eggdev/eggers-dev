import { deleteCertification } from '@repo/bank/contract/credentials';
import { certificationRemoval, deleteCertificationRow } from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Deletes one certification. One that is gone already changes nothing. */
export const deleteCertificationServer = serverChange(deleteCertification, {
  run: (input, { db, actor }) =>
    deleteCertificationRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(certificationRemoval)),
    ),
});
