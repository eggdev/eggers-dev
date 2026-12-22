import * as Applications from '@repo/jobs/contract/applications';
import * as Contacts from '@repo/jobs/repo/contacts';
import * as Publication from '@repo/jobs/service/publication.server';
import { Clock, Effect } from 'effect';

/**
 * Writes the fields of a contact that the input names, under the rules of a
 * new contact. `contactedNow` takes the command's own time, as the local
 * change does.
 */
export const editContactServer = Publication.serverChange(Applications.editContact, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* Contacts.findContact(db, actor.organizationId, input.id);
      if (!current) {
        return yield* refuse('not-found', 'This contact is not on the job.');
      }
      const stored = Contacts.contactToRecord(current);
      const next = {
        name: input.name?.trim() ?? stored.name,
        email: input.email?.trim() ?? stored.email,
        profileUrl: input.profileUrl?.trim() ?? stored.profileUrl,
        lastContactedAt: input.contactedNow
          ? input.at
          : (input.lastContactedAt ?? stored.lastContactedAt),
      };
      const problem =
        Applications.contactProblem(next) ??
        (Applications.isTimeOrEmpty(next.lastContactedAt)
          ? undefined
          : 'Type a date such as 2026-12-08.');
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const row = yield* Contacts.saveContact(db, {
        ...current,
        ...next,
        kind: input.kind ?? current.kind,
        notes: input.notes?.trim() ?? current.notes,
        lastContactedAt: next.lastContactedAt === '' ? null : new Date(next.lastContactedAt),
        updatedAt: now,
      });
      return [Contacts.contactChange(row)];
    }),
});
