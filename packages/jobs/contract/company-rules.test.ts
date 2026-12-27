import { expect, test } from 'bun:test';

import * as CompanyRules from '@repo/jobs/contract/company-rules';

test('a company name compares without its case and legal suffix', () => {
  expect(CompanyRules.companyKeyOf('Google LLC')).toBe('google');
  expect(CompanyRules.companyKeyOf('  Fernwick, Inc. ')).toBe('fernwick');
});
