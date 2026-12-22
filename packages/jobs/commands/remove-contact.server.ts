import * as Applications from '@repo/jobs/contract/applications';
import * as Contacts from '@repo/jobs/repo/contacts';
import * as Publication from '@repo/jobs/service/publication.server';
import { Effect } from 'effect';

/** Deletes a contact. A contact that is gone already stays gone. */
export const removeContactServer = Publication.serverChange(Applications.removeContact, {
  run: (input, { db, actor }) =>
    Contacts.deleteContactRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(Contacts.contactRemoval)),
    ),
});
