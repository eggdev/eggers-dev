import * as Linkedin from '@repo/jobs/contract/linkedin';
import * as WriteLinkedin from '@repo/jobs/jobs/write-linkedin';
import * as LinkedinModule from '@repo/jobs/repo/linkedin';
import * as Publication from '@repo/jobs/service/publication.server';
import * as Jobs from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

export const writeLinkedInServer = Publication.serverChange(Linkedin.writeLinkedIn, {
  run: (_input, { db, actor: { organizationId } }) =>
    Effect.gen(function* () {
      const current = yield* LinkedinModule.findLinkedIn(db, organizationId);
      const now = yield* Clock.currentTimeMillis;
      const last = current?.updatedAt.getTime() ?? 0;
      if (current?.state === 'writing' && now - last < Linkedin.linkedinLimits.stoppedAfterMs) {
        return [];
      }
      const updatedAt = new Date(Math.max(now, last + 1));
      const outbox = yield* Jobs.Outbox;
      yield* outbox.enqueue(
        db,
        WriteLinkedin.writeLinkedIn,
        {},
        {
          id: WriteLinkedin.linkedInRunId(organizationId, updatedAt),
          organizationId,
        },
      );
      return [
        LinkedinModule.linkedinChange(
          yield* LinkedinModule.saveLinkedIn(db, {
            id: Linkedin.linkedinId,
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
