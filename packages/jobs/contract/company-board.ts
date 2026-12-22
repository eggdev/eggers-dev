import * as Boards from '@repo/jobs/contract/boards';
import type { Company, OtherAts } from '@repo/jobs/contract/companies';

const otherProviderNames: globalThis.Record<OtherAts, string> = {
  workday: 'Workday',
  smartrecruiters: 'SmartRecruiters',
  workable: 'Workable',
  rippling: 'Rippling',
  bamboohr: 'BambooHR',
  recruitee: 'Recruitee',
  teamtailor: 'Teamtailor',
  icims: 'iCIMS',
  'lever-eu': 'Lever EU',
};

/** The provider's public jobs page when the directory identifies a board. */
export function directoryBoard(company: Company) {
  if (company.status === 'board') {
    return {
      provider: Boards.providerNames[company.provider],
      url: Boards.boardUrlOf({
        provider: company.provider,
        name: company.board,
        eu: false,
        postingId: '',
      }),
    };
  }
  if (company.status === 'other-ats') {
    return { provider: otherProviderNames[company.provider], url: company.url };
  }
  return null;
}
