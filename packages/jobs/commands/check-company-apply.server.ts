import { checkCompanyApply } from '@repo/jobs/contract/apply-guide';
import { companyKeyOf } from '@repo/jobs/contract/company-rules';
import { queueCompanyApplyCheck } from '@repo/jobs/jobs/check-apply-guide';
import { isPublicCareersUrl } from '@repo/jobs/service/apply-guide';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Outbox } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/** Queues an on-demand check of one company's own careers page for apply instructions. */
export const checkCompanyApplyServer = serverChange(checkCompanyApply, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const company = input.company.trim();
      if (!companyKeyOf(company)) {
        return yield* refuse('invalid-value', 'Enter a company name to check.');
      }
      if (input.careersUrl && !isPublicCareersUrl(input.careersUrl)) {
        return yield* refuse('invalid-value', 'Paste a public https:// careers page link.');
      }
      const outbox = yield* Outbox;
      yield* queueCompanyApplyCheck(
        db,
        actor.organizationId,
        {
          company,
          careersUrl: input.careersUrl ?? undefined,
          jobUrl: input.jobUrl ?? undefined,
          force: input.force === true,
        },
        outbox,
      );
      return [];
    }),
});
