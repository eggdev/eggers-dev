import * as CommitParts from '@repo/jobs/jobs/commit-parts';
import * as Discovered from '@repo/jobs/jobs/discovered';
import type { Found } from '@repo/jobs/jobs/discovered';
import type { ScreeningOutcome } from '@repo/jobs/jobs/screen-discovered';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Sources from '@repo/jobs/repo/sources';
import * as Publication from '@repo/jobs/service/publication.server';
import type { SqlDatabase } from '@repo/sync/service/database';
import type { Change } from '@repo/sync/types/protocol';
import { Effect } from 'effect';

/** Relists returned catalog jobs (`repostCount + 1`) and unlists jobs that left the board. */
function syncCatalogListings(
  tx: SqlDatabase,
  organizationId: string,
  prefix: string,
  ids: ReadonlySet<string>,
  onBoard: ReadonlySet<string>,
  at: Date,
) {
  return Effect.gen(function* () {
    const changes: Change[] = [];
    for (const job of yield* Sources.jobsWithKeyPrefix(tx, organizationId, 'catalog', prefix)) {
      const relist = !job.listed && onBoard.has(job.postingKey);
      if (ids.has(job.id) && (relist || (job.listed && !onBoard.has(job.postingKey)))) {
        changes.push(
          Jobs.jobChange(
            yield* Jobs.saveJob(tx, {
              ...job,
              listed: relist,
              repostCount: relist ? job.repostCount + 1 : job.repostCount,
              updatedAt: at,
            }),
          ),
        );
      }
    }
    return changes;
  });
}

/** Syncs relists (`repostCount + 1`), unlists gone jobs, and adds kept postings for one catalog board. */
export function catalogToggleParts(params: {
  readonly db: SqlDatabase;
  readonly organizationId: string;
  readonly prefix: string;
  readonly key: string;
  readonly kept: ReadonlyArray<Found>;
  readonly onBoard: ReadonlySet<string>;
  readonly screening: ScreeningOutcome;
  readonly at: Date;
}) {
  const { db, organizationId, prefix, key, kept, onBoard, screening, at } = params;
  return Effect.gen(function* () {
    const toggled = (yield* Sources.jobsWithKeyPrefix(
      db,
      organizationId,
      'catalog',
      prefix,
    )).filter((job) => job.listed !== onBoard.has(job.postingKey));
    const writes = [
      ...CommitParts.partsOf(
        kept,
        (entry) =>
          CommitParts.sizeOfJob(entry) +
          CommitParts.sizeOfFit(screening.quickFits.get(entry.postingKey)),
      ).map((part) => ({
        countsAsAdded: true,
        key: CommitParts.partKeyOf(
          key,
          'add',
          part.map((entry) => entry.postingKey),
        ),
        write: (tx: SqlDatabase) => Discovered.addFound(tx, organizationId, part, at, screening),
      })),
      ...CommitParts.partsOf(toggled, CommitParts.sizeOfJob).map((part) => ({
        countsAsAdded: false,
        key: CommitParts.partKeyOf(
          key,
          'gone',
          part.map((job) => job.id),
        ),
        write: (tx: SqlDatabase) =>
          syncCatalogListings(
            tx,
            organizationId,
            prefix,
            new Set(part.map((job) => job.id)),
            onBoard,
            at,
          ),
      })),
    ];
    let added = 0;
    for (const part of writes) {
      let partAdded = 0;
      yield* Publication.commitAsSystem(organizationId, part.key, (tx) =>
        Effect.gen(function* () {
          const written = yield* part.write(tx);
          partAdded = part.countsAsAdded ? Discovered.countAddedJobs(written) : 0;
          return written;
        }),
      );
      added += partAdded;
    }
    return added;
  });
}
