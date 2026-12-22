import * as Applications from '@repo/jobs/contract/applications';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Publication from '@repo/jobs/service/publication.server';
import { Clock, Effect } from 'effect';

const dateOf = (value: string) => (value === '' ? null : new Date(value));

/** The follow-up the input asks for: days after its time, a day it names, or the stored one. */
function followUpOfInput(
  input: {
    readonly at: string;
    readonly followUpAt?: string | null;
    readonly followUpInDays?: number | null;
  },
  stored: Date | null,
): Date | null {
  if (input.followUpInDays !== null && input.followUpInDays !== undefined) {
    return new Date(Applications.followUpOf(input.at, input.followUpInDays));
  }
  return input.followUpAt === null || input.followUpAt === undefined
    ? stored
    : dateOf(input.followUpAt);
}

/**
 * Writes how the owner applied for a job, when, the follow-up date and the
 * notes. A field left out keeps its value, and a time of '' clears it.
 * `followUpInDays` counts from the command's own time, as the local change
 * does. The server refuses a time that is not one, and a follow-up more than
 * a year ahead.
 */
export const editApplicationServer = Publication.serverChange(Applications.editApplication, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* Jobs.findJob(db, actor.organizationId, input.id);
      if (!current) {
        return yield* refuse('not-found', 'This job is not in your list.');
      }
      for (const value of [input.appliedAt, input.followUpAt]) {
        if (value !== null && value !== undefined && !Applications.isTimeOrEmpty(value)) {
          return yield* refuse('invalid-value', 'Type a date such as 2026-12-08.');
        }
      }
      const days = input.followUpInDays;
      if (
        days !== null &&
        days !== undefined &&
        (days < 1 || days > Applications.followUpMostDays)
      ) {
        return yield* refuse('invalid-value', 'Set the follow-up within a year.');
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const row = yield* Jobs.saveJob(db, {
        ...current,
        appliedVia: input.appliedVia ?? current.appliedVia,
        appliedAt:
          input.appliedAt === null || input.appliedAt === undefined
            ? current.appliedAt
            : dateOf(input.appliedAt),
        followUpAt: followUpOfInput(input, current.followUpAt),
        notes: input.notes ?? current.notes,
        updatedAt: now,
      });
      return [Jobs.jobChange(row)];
    }),
});
