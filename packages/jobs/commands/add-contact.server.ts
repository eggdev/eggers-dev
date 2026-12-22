import * as Applications from '@repo/jobs/contract/applications';
import * as Contacts from '@repo/jobs/repo/contacts';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Publication from '@repo/jobs/service/publication.server';
import { Clock, Effect } from 'effect';

/**
 * Adds a contact to a job. It refuses a contact with no name, an email or a
 * profile link that is not one, and a job that is not in the list.
 */
export const addContactServer = Publication.serverChange(Applications.addContact, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      if (!(yield* Jobs.findJob(db, organizationId, input.jobId))) {
        return yield* refuse('not-found', 'This job is not in your list.');
      }
      const problem =
        Applications.contactProblem(input) ??
        (Applications.isTimeOrEmpty(input.lastContactedAt)
          ? undefined
          : 'Type a date such as 2026-12-08.');
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const row = yield* Contacts.saveContact(db, {
        id: input.id,
        organizationId,
        jobId: input.jobId,
        name: input.name.trim(),
        kind: input.kind,
        email: input.email.trim(),
        profileUrl: input.profileUrl.trim(),
        notes: input.notes.trim(),
        lastContactedAt: input.lastContactedAt === '' ? null : new Date(input.lastContactedAt),
        createdAt: now,
        updatedAt: now,
      });
      return [Contacts.contactChange(row)];
    }),
});
