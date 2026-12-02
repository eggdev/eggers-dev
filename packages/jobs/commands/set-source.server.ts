import { setSource } from '@repo/jobs/contract/sources';
import { readHackerNews } from '@repo/jobs/jobs/read-hn';
import { readX } from '@repo/jobs/jobs/read-x';
import { findSource, saveSource, sourceChange } from '@repo/jobs/repo/sources';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Outbox } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/**
 * Turns a source on or off. Turning Hacker News or X on asks for a read at
 * once, after the commit; the read of X still keeps its daily cap. The
 * catalog goes on at its next run, within 10 minutes.
 */
export const setSourceServer = serverChange(setSource, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const at = new Date(yield* Clock.currentTimeMillis);
      const current = yield* findSource(db, organizationId, input.id, at);
      const row = yield* saveSource(db, { ...current, enabled: input.enabled, updatedAt: at });
      if (input.enabled && !current.enabled && input.id !== 'catalog') {
        const outbox = yield* Outbox;
        const options = {
          id: `jobs/read-${input.id}:${organizationId}:${input.at}`,
          organizationId: null,
        };
        yield* input.id === 'hn'
          ? outbox.enqueue(db, readHackerNews, {}, options)
          : outbox.enqueue(db, readX, {}, options);
      }
      return [sourceChange(row)];
    }),
});
