import { addContact, contactProblem, isTimeOrEmpty } from '@repo/jobs/contract/applications';
import { contactChange, saveContact } from '@repo/jobs/repo/contacts';
import { findJob } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Adds a contact to a job. It refuses a contact with no name, an email or a
 * profile link that is not one, and a job that is not in the list.
 */
export const addContactServer = serverChange(addContact, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      if (!(yield* findJob(db, organizationId, input.jobId))) {
        return yield* refuse('not-found', 'This job is not in your list.');
      }
      const problem =
        contactProblem(input) ??
        (isTimeOrEmpty(input.lastContactedAt) ? undefined : 'Type a date such as 2026-12-08.');
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const row = yield* saveContact(db, {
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
      return [contactChange(row)];
    }),
});
