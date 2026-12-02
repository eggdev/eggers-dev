import { removeContact } from '@repo/jobs/contract/applications';
import { contactRemoval, deleteContactRow } from '@repo/jobs/repo/contacts';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Deletes a contact. A contact that is gone already stays gone. */
export const removeContactServer = serverChange(removeContact, {
  run: (input, { db, actor }) =>
    deleteContactRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(contactRemoval)),
    ),
});
