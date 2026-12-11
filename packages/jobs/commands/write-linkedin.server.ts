import { linkedinId, linkedinLimits, writeLinkedIn } from '@repo/jobs/contract/linkedin';
import { linkedInRunId, writeLinkedIn as writeLinkedInWork } from '@repo/jobs/jobs/write-linkedin';
import { findLinkedIn, linkedinChange, saveLinkedIn } from '@repo/jobs/repo/linkedin';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Outbox } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

export const writeLinkedInServer = serverChange(writeLinkedIn, {
  run: (_input, { db, actor: { organizationId } }) =>
    Effect.gen(function* () {
      const current = yield* findLinkedIn(db, organizationId);
      const now = yield* Clock.currentTimeMillis;
      const last = current?.updatedAt.getTime() ?? 0;
      if (current?.state === 'writing' && now - last < linkedinLimits.stoppedAfterMs) {
        return [];
      }
      const updatedAt = new Date(Math.max(now, last + 1));
      const outbox = yield* Outbox;
      yield* outbox.enqueue(
        db,
        writeLinkedInWork,
        {},
        {
          id: linkedInRunId(organizationId, updatedAt),
          organizationId,
        },
      );
      return [
        linkedinChange(
          yield* saveLinkedIn(db, {
            id: linkedinId,
            organizationId,
            headline: current?.headline ?? '',
            about: current?.about ?? '',
            entries: current?.entries ?? [],
            bankVersion: current?.bankVersion ?? '',
            state: 'writing',
            problem: '',
            updatedAt,
          }),
        ),
      ];
    }),
});
