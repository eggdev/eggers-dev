import * as Credentials from '@repo/bank/contract/credentials';
import * as CredentialRepo from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Deletes one certification. One that is gone already changes nothing. */
export const deleteCertificationServer = serverChange(Credentials.deleteCertification, {
  run: (input, { db, actor }) =>
    CredentialRepo.deleteCertificationRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(CredentialRepo.certificationRemoval)),
    ),
});
