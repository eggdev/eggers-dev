import * as Jobs from '@repo/jobs/contract/jobs';
import * as JobsModule from '@repo/jobs/repo/jobs';
import * as Publication from '@repo/jobs/service/publication.server';
import { Effect } from 'effect';

/** Stops watching a company. The jobs it gave stay. A company that is gone already stays gone. */
export const removeCompanyServer = Publication.serverChange(Jobs.removeCompany, {
  run: (input, { db, actor }) =>
    JobsModule.deleteCompanyRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(JobsModule.companyRemoval)),
    ),
});
