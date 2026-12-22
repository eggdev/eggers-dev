import * as Credentials from '@repo/bank/contract/credentials';
import * as CredentialRepo from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Deletes one school. One that is gone already changes nothing. */
export const deleteEducationServer = serverChange(Credentials.deleteEducation, {
  run: (input, { db, actor }) =>
    CredentialRepo.deleteEducationRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(CredentialRepo.educationRemoval)),
    ),
});
