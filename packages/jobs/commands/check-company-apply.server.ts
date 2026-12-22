import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as CompanyRules from '@repo/jobs/contract/company-rules';
import * as CheckApplyGuide from '@repo/jobs/jobs/check-apply-guide';
import * as ApplyGuideModule from '@repo/jobs/service/apply-guide';
import * as Publication from '@repo/jobs/service/publication.server';
import * as Jobs from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/** Queues an on-demand check of one company's own careers page for apply instructions. */
export const checkCompanyApplyServer = Publication.serverChange(ApplyGuide.checkCompanyApply, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const company = input.company.trim();
      if (!CompanyRules.companyKeyOf(company)) {
        return yield* refuse('invalid-value', 'Enter a company name to check.');
      }
      if (input.careersUrl && !ApplyGuideModule.isPublicCareersUrl(input.careersUrl)) {
        return yield* refuse('invalid-value', 'Paste a public https:// careers page link.');
      }
      const outbox = yield* Jobs.Outbox;
      yield* CheckApplyGuide.queueCompanyApplyCheck(
        db,
        actor.organizationId,
        {
          company,
          ...(input.careersUrl ? { careersUrl: input.careersUrl } : {}),
          ...(input.jobUrl ? { jobUrl: input.jobUrl } : {}),
          force: input.force === true,
        },
        outbox,
      );
      return [];
    }),
});
