import { setSource } from '@repo/jobs/contract/sources';
import { readCatalog } from '@repo/jobs/jobs/read-catalog';
import { readHackerNews } from '@repo/jobs/jobs/read-hn';
import { readX } from '@repo/jobs/jobs/read-x';
import { findSource, saveSource, sourceChange } from '@repo/jobs/repo/sources';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Outbox } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/**
 * Turns a source on or off. Turning one on asks for a read at once, after
 * the commit: the next 50 boards of the catalog's day, the new posts of the
 * Hacker News thread, or a search of X that still keeps its daily cap.
 */
export const setSourceServer = serverChange(setSource, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const at = new Date(yield* Clock.currentTimeMillis);
      const current = yield* findSource(db, organizationId, input.id, at);
      const row = yield* saveSource(db, { ...current, enabled: input.enabled, updatedAt: at });
      if (input.enabled && !current.enabled) {
        const outbox = yield* Outbox;
        const options = {
          id: `jobs/read-${input.id}:${organizationId}:${input.at}`,
          organizationId: null,
        };
        if (input.id === 'catalog') {
          yield* outbox.enqueue(db, readCatalog, {}, options);
        } else if (input.id === 'hn') {
          yield* outbox.enqueue(db, readHackerNews, {}, options);
        } else {
          yield* outbox.enqueue(db, readX, {}, options);
        }
      }
      return [sourceChange(row)];
    }),
});
