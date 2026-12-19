import { pullId, pullNow } from '@repo/jobs/contract/board-openings';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { companiesOf, findPull, pullChange, savePull } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Outbox } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/** A pull that has run this long has stopped, and a new one may start. */
const stoppedAfter = 15 * 60 * 1000;

/**
 * Marks the pull as running and asks for it, after this transaction
 * commits. A pull that runs already, and an organization that watches no
 * company, change nothing.
 */
export const pullNowServer = serverChange(pullNow, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const now = yield* Clock.currentTimeMillis;
      const current = yield* findPull(db, organizationId);
      const runs = current?.running && now - (current.startedAt?.getTime() ?? 0) < stoppedAfter;
      if (runs || (yield* companiesOf(db, organizationId)).length === 0) {
        return [];
      }
      const row = yield* savePull(db, {
        id: pullId,
        organizationId,
        running: true,
        startedAt: new Date(now),
        finishedAt: current?.finishedAt ?? null,
      });
      const outbox = yield* Outbox;
      yield* outbox.enqueue(
        db,
        pullBoards,
        { companyId: '' },
        {
          id: `jobs/pull-now:${organizationId}:${input.at}`,
          organizationId,
        },
      );
      return [pullChange(row)];
    }),
});
