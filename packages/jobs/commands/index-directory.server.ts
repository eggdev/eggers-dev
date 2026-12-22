import * as BoardIndex from '@repo/jobs/contract/board-index';
import * as IndexDirectory from '@repo/jobs/jobs/index-directory';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import * as Publication from '@repo/jobs/service/publication.server';
import * as Jobs from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

const staleRunMs = BoardIndex.directoryIndexLimits.staleRunMinutes * 60 * 1000;
const doneCursor = '~done';

/**
 * Starts or refreshes indexing of all supported directory ATS boards for the organization.
 * Idempotent while an active indexing pass ran within `staleRunMinutes`.
 */
export const indexDirectoryServer = Publication.serverChange(BoardIndex.indexDirectory, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const now = yield* Clock.currentTimeMillis;
      const at = new Date(now);
      const current = yield* BoardOpenings.findBoardIndex(db, organizationId);
      const activeRun = current?.running && now - current.updatedAt.getTime() < staleRunMs;
      if (activeRun) {
        return [];
      }
      const totalBoards =
        current?.totalBoards || DirectoryBoards.getBundledDirectoryBoards().length;
      const base = current ?? BoardOpenings.blankBoardIndexRow(organizationId, totalBoards, at);
      const counts = yield* BoardOpenings.boardIndexCounts(db, organizationId, now);
      const startingFresh = base.cycleStartedAt === null || base.cursor === doneCursor;
      const saved = yield* BoardOpenings.saveBoardIndex(db, {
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
      const outbox = yield* Jobs.Outbox;
      yield* outbox.enqueue(
        db,
        IndexDirectory.indexDirectoryBoards,
        { force: true },
        {
          id: `jobs/index-directory:${organizationId}:${input.at}`,
          organizationId,
        },
      );
      return [BoardOpenings.boardIndexChange(saved)];
    }),
});
