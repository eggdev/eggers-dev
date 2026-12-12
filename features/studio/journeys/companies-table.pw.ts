/**
 * companies-table: Expand org rows inline on the Companies data table to inspect nested jobs,
 * filter by software roles or company size, sort headings, save jobs, and toggle Watch inline.
 * Contract: docs/contributing/architecture/job-sources.md#the-company-list
 * Entry: Companies in the Studio sidebar or phone tab bar (/studio/companies).
 * Isolation and cleanup: a fresh dev organization. Board responses are fixed at the HTTP boundary.
 */
import { readFileSync } from 'node:fs';

import { expect } from '@playwright/test';
import { boardUrlOf } from '@repo/jobs/contract/boards';
import { companiesOf } from '@repo/jobs/contract/companies';
import { accessible } from '@repo/journeys/testing/a11y';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { test } from '@repo/journeys/testing/test';

const companies = companiesOf(readFileSync('packages/jobs/contract/companies.txt', 'utf-8'));
const selected = companies.find(
  (company) =>
    company.status === 'board' && company.provider === 'ashby' && company.domain && company.careers,
);
if (selected?.status !== 'board') {
  throw new Error('The table journey needs a company with a readable board.');
}
const employer = selected;
const boardUrl = boardUrlOf({
  provider: employer.provider,
  name: employer.board,
  eu: false,
  postingId: '',
});
const adyen = companies.find((company) => company.name === 'Adyen');
if (adyen?.status !== 'board') {
  throw new Error('The table journey needs Adyen with a readable board.');
}
const adyenBoardUrl = boardUrlOf({
  provider: adyen.provider,
  name: adyen.board,
  eu: false,
  postingId: '',
});
const openings = [
  {
    id: 'senior',
    title: 'Senior Engineer',
    department: 'Engineering',
    workplace: 'Remote',
    postedAt: '2026-12-01T12:00:00Z',
    pay: '210,000–250,000 USD a year',
  },
  {
    id: 'designer',
    title: 'Product Designer',
    department: 'Design',
    workplace: 'Hybrid',
    postedAt: '2026-11-10T09:00:00Z',
  },
  {
    id: 'support',
    title: 'Support Engineer',
    department: 'Support',
    workplace: 'Remote',
    postedAt: '',
  },
].map((row) => ({ ...row, place: 'London', url: `${boardUrl}/${row.id}` }));

test('expand an org row inline to inspect nested jobs, filter, add to Jobs, and watch', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);
  let employerReads = 0;
  let adyenReads = 0;
  await page.route('**/studio/boards/openings?**', async (route) => {
    const requestedUrl = new URL(route.request().url()).searchParams.get('url');
    if (requestedUrl === boardUrl) {
      employerReads++;
      await route.fulfill({ json: { openings, checkedAt: '2026-12-05T12:00:00Z' } });
      return;
    }
    if (requestedUrl === adyenBoardUrl) {
      adyenReads++;
      await route.fulfill({
        json: {
          checkedAt: '2026-12-11T12:00:00Z',
          openings: [
            {
              id: 'adyen-swe',
              title: 'Senior Software Engineer, Payments',
              department: 'Engineering',
              workplace: 'Hybrid',
              place: 'Amsterdam',
              postedAt: '2026-12-11T10:00:00Z',
              url: `${adyenBoardUrl}/jobs/adyen-swe`,
            },
          ],
        },
      });
      return;
    }
    throw new Error(`Unexpected board read for ${requestedUrl}`);
  });
  await page.goto('/studio/companies');
  const directoryTable = page.getByRole('table', { name: 'Company directory' });
  await expect(directoryTable).toBeVisible();

  await page.getByLabel('Company size', { exact: true }).selectOption('enterprise');
  await expect(page.getByText(/of \d+ companies/u)).toBeVisible();
  const sortSelect = page.getByLabel('Sort by', { exact: true });
  if (await sortSelect.isVisible()) {
    await sortSelect.selectOption('size:desc');
  } else {
    const sizeHead = directoryTable.getByRole('columnheader', { name: 'Size' });
    await sizeHead.getByRole('button', { name: 'Size' }).click();
    await expect(sizeHead).toHaveAttribute('aria-sort', 'descending');
  }
  await page.getByRole('button', { name: 'Clear filters' }).click();

  const companyHead = directoryTable.getByRole('columnheader', { name: 'Company' });
  await companyHead.getByRole('button', { name: 'Company' }).click();
  await expect(companyHead).toHaveAttribute('aria-sort', 'ascending');

  await page.getByLabel('Search companies', { exact: true }).fill(employer.domain);
  expect(employerReads).toBe(0);

  const expandBtn = page.getByRole('button', {
    name: `Expand jobs for ${employer.name}`,
    exact: true,
  });
  await expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
  await expandBtn.click();
  expect(employerReads).toBe(1);
  await expect(
    page.getByRole('button', { name: `Collapse jobs for ${employer.name}`, exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');

  const nestedTable = page.getByRole('table', { name: `${employer.name} jobs` });
  const nestedRows = nestedTable.getByRole('row').filter({ has: page.getByRole('cell') });
  await expect(nestedRows).toHaveCount(3);
  await expect(nestedTable).toContainText('Senior Engineer');
  await expect(nestedTable).toContainText('210,000–250,000 USD a year');

  await page.getByRole('switch', { name: 'Software only', exact: true }).click();
  await expect(nestedRows).toHaveCount(1);
  await expect(nestedRows.first()).toContainText('Senior Engineer');

  await accessible(page, 'company directory with nested org jobs expanded');

  await nestedTable
    .getByRole('button', { name: 'Add to Jobs, Senior Engineer', exact: true })
    .click();
  await expect(nestedTable.getByText('Found', { exact: true })).toBeVisible();
  await expect(
    nestedTable.getByRole('link', { name: 'Senior Engineer', exact: true }),
  ).toHaveAttribute('href', /\/studio\/jobs\/[^/?#]+$/u);

  await page.getByRole('button', { name: `Watch ${employer.name}`, exact: true }).click();
  await expect(
    page.getByRole('button', { name: `Stop watching ${employer.name}`, exact: true }),
  ).toBeVisible();
  await page.getByLabel('Search companies', { exact: true }).fill('');
  await page.getByRole('navigation', { name: 'Company views' }).getByText('Watching').click();
  await expect(
    directoryTable.getByRole('button', { name: /^(?:Expand|Collapse) jobs for /u }),
  ).toHaveCount(1);
  await expect(page.getByRole('status').first()).toContainText('1 company');
  await expect(directoryTable).toContainText(employer.name);

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText(/Page 2 of /u)).toBeVisible();
  await page.getByRole('button', { name: `Expand jobs for ${adyen.name}`, exact: true }).click();
  expect(adyenReads).toBe(1);
  await expect(page.getByRole('table', { name: `${adyen.name} jobs` })).toContainText(
    'Senior Software Engineer, Payments',
  );
  await expect(page.getByText(/Page 2 of /u)).toBeVisible();

  const other = companies.find(
    (company) => company.status === 'other-ats' && company.provider === 'workday',
  );
  if (other?.status !== 'other-ats') {
    throw new Error('The table journey needs an external board.');
  }
  await page.getByLabel('Search companies', { exact: true }).fill(other.domain);
  await page.getByRole('button', { name: `Expand jobs for ${other.name}`, exact: true }).click();
  await expect(page.getByText('Workday does not publish a public JSON feed here.')).toBeVisible();
  expect(employerReads).toBe(1);
  expect(adyenReads).toBe(1);
});
