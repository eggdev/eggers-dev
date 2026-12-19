import { partKeyOf, partsOf, sizeOfFit, sizeOfJob } from '@repo/jobs/jobs/commit-parts';
import { addFound, countAddedJobs } from '@repo/jobs/jobs/discovered';
import type { Found } from '@repo/jobs/jobs/discovered';
import type { ScreeningOutcome } from '@repo/jobs/jobs/screen-discovered';
import { jobChange, saveJob } from '@repo/jobs/repo/jobs';
import { jobsWithKeyPrefix } from '@repo/jobs/repo/sources';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { commitAsSystem } from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Effect } from 'effect';

/** Relists returned catalog jobs (`repostCount + 1`) and unlists jobs that left the board. */
function syncCatalogListings(
  tx: DrizzleDatabase,
  organizationId: string,
  prefix: string,
  ids: ReadonlySet<string>,
  onBoard: ReadonlySet<string>,
  at: Date,
) {
  return Effect.gen(function* () {
    const changes: Array<Change> = [];
    for (const job of yield* jobsWithKeyPrefix(tx, organizationId, 'catalog', prefix)) {
      const relist = !job.listed && onBoard.has(job.postingKey);
      if (ids.has(job.id) && (relist || (job.listed && !onBoard.has(job.postingKey)))) {
        changes.push(
          jobChange(
            yield* saveJob(tx, {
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
  readonly db: DrizzleDatabase;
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
    const toggled = (yield* jobsWithKeyPrefix(db, organizationId, 'catalog', prefix)).filter(
      (job) => job.listed !== onBoard.has(job.postingKey),
    );
    const writes = [
      ...partsOf(
        kept,
        (entry) => sizeOfJob(entry) + sizeOfFit(screening.quickFits.get(entry.postingKey)),
      ).map((part) => ({
        key: partKeyOf(
          key,
          'add',
          part.map((entry) => entry.postingKey),
        ),
        write: (tx: DrizzleDatabase) => addFound(tx, organizationId, part, at, screening),
      })),
      ...partsOf(toggled, sizeOfJob).map((part) => ({
        key: partKeyOf(
          key,
          'gone',
          part.map((job) => job.id),
        ),
        write: (tx: DrizzleDatabase) =>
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
      yield* commitAsSystem(organizationId, part.key, (tx) =>
        Effect.gen(function* () {
          const written = yield* part.write(tx);
          partAdded = countAddedJobs(written);
          return written;
        }),
      );
      added += partAdded;
    }
    return added;
  });
}
