import { directoryIndexLimits, indexDirectory } from '@repo/jobs/contract/board-index';
import { indexDirectoryBoards } from '@repo/jobs/jobs/index-directory';
import {
  blankBoardIndexRow,
  boardIndexChange,
  boardIndexCounts,
  findBoardIndex,
  saveBoardIndex,
} from '@repo/jobs/repo/board-openings';
import { bundledDirectoryBoards } from '@repo/jobs/service/directory-boards';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Outbox } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

const staleRunMs = directoryIndexLimits.staleRunMinutes * 60 * 1000;
const doneCursor = '~done';

/**
 * Starts or refreshes indexing of all supported directory ATS boards for the organization.
 * Idempotent while an active indexing pass ran within `staleRunMinutes`.
 */
export const indexDirectoryServer = serverChange(indexDirectory, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const now = yield* Clock.currentTimeMillis;
      const at = new Date(now);
      const current = yield* findBoardIndex(db, organizationId);
      const activeRun = current?.running && now - current.updatedAt.getTime() < staleRunMs;
      if (activeRun) {
        return [];
      }
      const totalBoards = current?.totalBoards || bundledDirectoryBoards.length;
      const base = current ?? blankBoardIndexRow(organizationId, totalBoards, at);
      const counts = yield* boardIndexCounts(db, organizationId, now);
      const startingFresh = base.cycleStartedAt === null || base.cursor === doneCursor;
      const saved = yield* saveBoardIndex(db, {
        ...base,
        enabled: true,
        running: true,
        cursor: startingFresh ? '' : base.cursor,
        indexedBoards: counts.indexedBoards,
        totalBoards,
        totalOpenings: counts.totalOpenings,
        sweOpenings: counts.sweOpenings,
        cycleStartedAt: startingFresh ? at : base.cycleStartedAt,
        cycleFinishedAt: startingFresh ? null : base.cycleFinishedAt,
        problem: '',
        updatedAt: at,
      });
      const outbox = yield* Outbox;
      yield* outbox.enqueue(
        db,
        indexDirectoryBoards,
        { force: true },
        {
          id: `jobs/index-directory:${organizationId}:${input.at}`,
          organizationId,
        },
      );
      return [boardIndexChange(saved)];
    }),
});
