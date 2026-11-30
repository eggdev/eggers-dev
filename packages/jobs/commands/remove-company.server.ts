import { removeCompany } from '@repo/jobs/contract/jobs';
import { companyRemoval, deleteCompanyRow } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Stops watching a company. The jobs it gave stay. A company that is gone already stays gone. */
export const removeCompanyServer = serverChange(removeCompany, {
  run: (input, { db, actor }) =>
    deleteCompanyRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(companyRemoval)),
    ),
});
