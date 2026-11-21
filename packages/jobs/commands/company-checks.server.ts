import { boardLinkProblem, boardOf, boardUrlOf } from '@repo/jobs/contract/boards';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { companiesOf } from '@repo/jobs/repo/jobs';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Outbox } from '@repo/sync/service/jobs';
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
  db: DrizzleDatabase,
  organizationId: string,
  link: string,
  companyId: string,
) {
  return Effect.gen(function* () {
    const board = boardOf(link);
    if (!board) {
      const problem: Checked = {
        problem: boardLinkProblem(link) ?? 'Paste the link to the job board.',
      };
      return problem;
    }
    const boardUrl = boardUrlOf(board);
    const watched = yield* companiesOf(db, organizationId);
    if (watched.some((company) => company.boardUrl === boardUrl && company.id !== companyId)) {
      const taken: Checked = { problem: 'You watch this job board already.' };
      return taken;
    }
    const checked: Checked = { boardUrl };
    return checked;
  });
}

/** Asks for a read of one company's board, after this transaction commits. */
export function askForRead(
  db: DrizzleDatabase,
  organizationId: string,
  companyId: string,
  at: string,
) {
  return Effect.gen(function* () {
    const outbox = yield* Outbox;
    yield* outbox.enqueue(
      db,
      pullBoards,
      { companyId },
      {
        id: `jobs/pull-company:${organizationId}:${companyId}:${at}`,
        organizationId,
      },
    );
  });
}
