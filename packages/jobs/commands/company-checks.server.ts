import * as Boards from '@repo/jobs/contract/boards';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as Jobs from '@repo/jobs/repo/jobs';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as JobsModule from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/** A board link as the studio stores it, or why it cannot be watched. */
type Checked = { readonly boardUrl: string } | { readonly problem: string };

/**
 * The checks of a board link that the add and the edit of a watched company
 * share. A link must name a supported board, and the organization may watch
 * each board once. It answers the link as the studio stores it, or the
 * sentence of the problem.
 */
export function checkedBoardUrl(
  db: SqlDatabase,
  organizationId: string,
  link: string,
  companyId: string,
) {
  return Effect.gen(function* () {
    const board = Boards.boardOf(link);
    if (!board) {
      const problem: Checked = {
        problem: Boards.boardLinkProblem(link) ?? 'Paste the link to the job board.',
      };
      return problem;
    }
    const boardUrl = Boards.boardUrlOf(board);
    const watched = yield* Jobs.companiesOf(db, organizationId);
    if (watched.some((company) => company.boardUrl === boardUrl && company.id !== companyId)) {
      const taken: Checked = { problem: 'You watch this job board already.' };
      return taken;
    }
    const checked: Checked = { boardUrl };
    return checked;
  });
}

/** Asks for a read of one company's board, after this transaction commits. */
export function askForRead(db: SqlDatabase, organizationId: string, companyId: string, at: string) {
  return Effect.gen(function* () {
    const outbox = yield* JobsModule.Outbox;
    yield* outbox.enqueue(
      db,
      PullBoards.pullBoards,
      { companyId },
      {
        id: `jobs/pull-company:${organizationId}:${companyId}:${at}`,
        organizationId,
      },
    );
  });
}
