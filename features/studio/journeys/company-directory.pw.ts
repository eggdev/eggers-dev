/**
 * company-directory: The owner browses the collected companies from an empty Jobs screen and finds a company's hiring links.
 * Contract: docs/contributing/architecture/job-sources.md#the-company-list
 * Entry: Browse companies on `/studio/jobs`
 * Isolation and cleanup: a fresh dev organization, read-only. External links are inspected without contacting employers.
 */
import { readFileSync } from 'node:fs';

import { expect } from '@playwright/test';
import { boardUrlOf } from '@repo/jobs/contract/boards';
import { companiesOf } from '@repo/jobs/contract/companies';
import { accessible } from '@repo/journeys/testing/a11y';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { test } from '@repo/journeys/testing/test';

const companies = companiesOf(readFileSync('packages/jobs/contract/companies.txt', 'utf-8'));

test('browse and search the shipped directory before watching a company', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);
  await page.goto('/studio/jobs');
  await expect(page.getByText('No jobs yet', { exact: true })).toBeVisible();
  await page.getByText('Browse companies', { exact: true }).click();
  await expect(page).toHaveURL(/\/studio\/jobs\/companies$/u);
  const list = page.getByRole('list', { name: 'Company directory' });
  const rows = list.getByRole('listitem');
  await expect(rows.first()).toBeVisible();
  const size = await rows.count();
  expect(size).toBeLessThan(companies.length);
  await expect(
    page.getByText(`1–${size} of ${companies.length.toLocaleString('en-US')} companies`),
  ).toBeVisible();
  await expect(rows.first().getByRole('heading')).toHaveText(companies[0].name);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(rows.first().getByRole('heading')).toHaveText(companies[size].name);
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(rows.first().getByRole('heading')).toHaveText(companies[0].name);
  await page.getByRole('button', { name: 'Next' }).click();

  const search = page.getByLabel('Search companies', { exact: true });
  for (const status of ['board', 'other-ats', 'careers-page', 'not-found'] as const) {
    const company = companies.find((item) => item.status === status);
    if (!company) {
      continue;
    }
    await search.fill((company.domain || company.name).toUpperCase());
    const row = rows.filter({
      has: page.getByRole('heading', { name: company.name, exact: true }),
    });
    await expect(row).toBeVisible();
    if (company.domain) {
      await expect(row.getByRole('link', { name: company.domain, exact: true })).toHaveAttribute(
        'href',
        `https://${company.domain}`,
      );
    }
    let board = '';
    if (company.status === 'board') {
      board = boardUrlOf({
        provider: company.provider,
        name: company.board,
        eu: false,
        postingId: '',
      });
    } else if (company.status === 'other-ats') {
      board = company.url;
    }
    const jobsLink = row.getByRole('link', { name: / jobs$/u });
    await expect(jobsLink).toHaveCount(board ? 1 : 0);
    if (board) {
      await expect(jobsLink).toHaveAttribute('href', board);
    }
    if (company.careers && company.careers !== board) {
      await expect(row.getByRole('link', { name: 'Careers', exact: true })).toHaveAttribute(
        'href',
        company.careers,
      );
    }
  }
  await accessible(page, 'company search results');
  await search.fill('this-company-does-not-exist.invalid');
  await expect(page.getByText('No matching companies. Try another name or website.')).toBeVisible();
  await expect(rows).toHaveCount(0);
  await search.fill('');
  await expect(rows.first().getByRole('heading')).toHaveText(companies[0].name);
  await page.reload();
  await expect(rows.first().getByRole('heading')).toHaveText(companies[0].name);
  await page.goto('/studio/jobs/watching');
  await page.getByText('Browse companies', { exact: true }).click();
  await expect(rows.first().getByRole('heading')).toHaveText(companies[0].name);
});
