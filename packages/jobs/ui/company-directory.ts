import { boardUrlOf, providerNames } from '@repo/jobs/contract/boards';
import { companiesOf } from '@repo/jobs/contract/companies';
import type { Company, OtherAts } from '@repo/jobs/contract/companies';
import companyText from '@repo/jobs/contract/companies.txt?raw';
import { companyMetadataMapOf } from '@repo/jobs/contract/company-metadata';
import companyMetadataText from '@repo/jobs/contract/company-metadata.txt?raw';

export const companyDirectory = companiesOf(companyText);
export const companyMetadata = companyMetadataMapOf(companyMetadataText);

const otherProviderNames: Record<OtherAts, string> = {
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
      provider: providerNames[company.provider],
      url: boardUrlOf({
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
