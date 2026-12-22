import * as Sources from '@repo/jobs/contract/sources';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import * as ReadHn from '@repo/jobs/jobs/read-hn';
import * as ReadX from '@repo/jobs/jobs/read-x';
import * as SourcesModule from '@repo/jobs/repo/sources';
import * as Publication from '@repo/jobs/service/publication.server';
import * as Jobs from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/**
 * Turns a source on or off. Turning one on asks for a read at once, after
 * the commit: the next 50 boards of the catalog's day, the new posts of the
 * Hacker News thread, or a search of X that still keeps its daily cap.
 */
export const setSourceServer = Publication.serverChange(Sources.setSource, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const at = new Date(yield* Clock.currentTimeMillis);
      const current = yield* SourcesModule.findSource(db, organizationId, input.id, at);
      const row = yield* SourcesModule.saveSource(db, {
        ...current,
        enabled: input.enabled,
        updatedAt: at,
      });
      if (input.enabled && !current.enabled) {
        const outbox = yield* Jobs.Outbox;
        const options = {
          id: `jobs/read-${input.id}:${organizationId}:${input.at}`,
          organizationId: null,
        };
        if (input.id === 'catalog') {
          yield* outbox.enqueue(db, ReadCatalog.readCatalog, {}, options);
        } else if (input.id === 'hn') {
          yield* outbox.enqueue(db, ReadHn.readHackerNews, {}, options);
        } else {
          yield* outbox.enqueue(db, ReadX.readX, {}, options);
        }
      }
      return [SourcesModule.sourceChange(row)];
    }),
});
