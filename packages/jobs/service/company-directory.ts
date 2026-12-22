import * as Companies from '@repo/jobs/contract/companies';
import companyText from '@repo/jobs/contract/companies.txt';
import * as CompanyMetadata from '@repo/jobs/contract/company-metadata';
import companyMetadataText from '@repo/jobs/contract/company-metadata.txt';

let cachedCompanyDirectory: ReturnType<typeof Companies.companiesOf> | undefined;
let cachedCompanyMetadata: ReturnType<typeof CompanyMetadata.companyMetadataMapOf> | undefined;

/** Checked-in company directory parsed lazily once on first read. */
export function getCompanyDirectory() {
  cachedCompanyDirectory ??= Companies.companiesOf(companyText);
  return cachedCompanyDirectory;
}

/** Checked-in company metadata map parsed lazily once on first read. */
export function getCompanyMetadata() {
  cachedCompanyMetadata ??= CompanyMetadata.companyMetadataMapOf(companyMetadataText);
  return cachedCompanyMetadata;
}
