import { askForRead, checkedBoardUrl } from '@repo/jobs/commands/company-checks.server';
import { addCompany } from '@repo/jobs/contract/jobs';
import { companyChange, saveCompany } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Watches a company. The server checks the board link with the check that
 * the studio runs, stores the link in its own form, and asks for a read of
 * the new board once the company is saved.
 */
export const addCompanyServer = serverChange(addCompany, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const checked = yield* checkedBoardUrl(db, organizationId, input.boardUrl, input.id);
      if ('problem' in checked) {
        return yield* refuse('invalid-value', checked.problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const row = yield* saveCompany(db, {
        id: input.id,
        organizationId,
        name: input.name.trim(),
        boardUrl: checked.boardUrl,
        lastReadAt: null,
        lastPostingCount: 0,
        lastKeptCount: 0,
        lastProblem: '',
        createdAt: now,
        updatedAt: now,
      });
      yield* askForRead(db, organizationId, input.id, input.at);
      return [companyChange(row)];
    }),
});
