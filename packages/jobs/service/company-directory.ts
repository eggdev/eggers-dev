import * as Companies from '@repo/jobs/contract/companies';
import companyText from '@repo/jobs/contract/companies.txt';
import * as CompanyMetadata from '@repo/jobs/contract/company-metadata';
import companyMetadataText from '@repo/jobs/contract/company-metadata.txt';

export const companyDirectory = Companies.companiesOf(companyText);
export const companyMetadata = CompanyMetadata.companyMetadataMapOf(companyMetadataText);
