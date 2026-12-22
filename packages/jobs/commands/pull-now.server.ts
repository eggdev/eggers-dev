import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Publication from '@repo/jobs/service/publication.server';
import * as JobsModule from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/** A pull that has run this long has stopped, and a new one may start. */
const stoppedAfter = 15 * 60 * 1000;

/**
 * Marks the pull as running and asks for it, after this transaction
 * commits. A pull that runs already, and an organization that watches no
 * company, change nothing.
 */
export const pullNowServer = Publication.serverChange(BoardOpenings.pullNow, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const now = yield* Clock.currentTimeMillis;
      const current = yield* Jobs.findPull(db, organizationId);
      const runs = current?.running && now - (current.startedAt?.getTime() ?? 0) < stoppedAfter;
      if (runs || (yield* Jobs.companiesOf(db, organizationId)).length === 0) {
        return [];
      }
      const row = yield* Jobs.savePull(db, {
        id: BoardOpenings.pullId,
        organizationId,
        running: true,
        startedAt: new Date(now),
        finishedAt: current?.finishedAt ?? null,
      });
      const outbox = yield* JobsModule.Outbox;
      yield* outbox.enqueue(
        db,
        PullBoards.pullBoards,
        { companyId: '' },
        {
          id: `jobs/pull-now:${organizationId}:${input.at}`,
          organizationId,
        },
      );
      return [Jobs.pullChange(row)];
    }),
});
