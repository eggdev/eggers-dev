import * as CompanyChecks from '@repo/jobs/commands/company-checks.server';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as JobsModule from '@repo/jobs/repo/jobs';
import * as Publication from '@repo/jobs/service/publication.server';
import { Clock, Effect } from 'effect';

/**
 * Changes the name or the board link of a watched company. A new link is
 * checked as on the add, clears the last read, and asks for a read of the
 * new board.
 */
export const editCompanyServer = Publication.serverChange(Jobs.editCompany, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const current = yield* JobsModule.findCompany(db, organizationId, input.id);
      if (!current) {
        return yield* refuse('not-found', 'You do not watch this company.');
      }
      let { boardUrl } = current;
      if (input.boardUrl !== undefined && input.boardUrl !== null) {
        const checked = yield* CompanyChecks.checkedBoardUrl(
          db,
          organizationId,
          input.boardUrl,
          input.id,
        );
        if ('problem' in checked) {
          return yield* refuse('invalid-value', checked.problem);
        }
        ({ boardUrl } = checked);
      }
      const moved = boardUrl !== current.boardUrl;
      const now = new Date(yield* Clock.currentTimeMillis);
      const row = yield* JobsModule.saveCompany(db, {
        ...current,
        ...(moved
          ? { lastReadAt: null, lastPostingCount: 0, lastKeptCount: 0, lastProblem: '' }
          : {}),
        name: input.name?.trim() ?? current.name,
        boardUrl,
        updatedAt: now,
      });
      if (moved) {
        yield* CompanyChecks.askForRead(db, organizationId, input.id, input.at);
      }
      return [JobsModule.companyChange(row)];
    }),
});
