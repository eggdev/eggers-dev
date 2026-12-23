/**
 * companies-table: Expand org rows inline on the Companies data table to inspect nested jobs,
 * filter by software roles or company size, sort headings, save jobs, and toggle Watch inline.
 * Contract: WatchedCompany, BoardIndex, jobs/add-company, jobs/remove-company
 * Entry: Companies in the Studio sidebar or phone tab bar (/studio/companies).
 * Isolation and cleanup: a fresh dev organization. Board responses are fixed at the HTTP boundary.
 */
import { readFileSync } from 'node:fs';

import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import * as Boards from '@repo/jobs/contract/boards';
import * as Companies from '@repo/jobs/contract/companies';
import { accessible } from '@repo/journeys/testing/a11y';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { test } from '@repo/journeys/testing/test';

async function loadMoreRows(page: Page, rows: Locator, expectedCount: number) {
  await expect(page.getByRole('button', { name: 'Show more', exact: true })).toBeVisible();
  const sentinel = page.locator('[data-infinite-sentinel]');
  await expect(sentinel).toBeAttached();
  await sentinel.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(rows).toHaveCount(expectedCount);
}

async function ensureFiltersOpen(page: Page, controlLabel: string) {
  const control = page.getByLabel(controlLabel, { exact: true });
  if (!(await control.isVisible())) {
    await page.getByRole('button', { name: /^Filters/u }).click();
  }
  await expect(control).toBeVisible();
}

const companies = Companies.companiesOf(
  readFileSync('packages/jobs/contract/companies.txt', 'utf-8'),
);
const selected = companies.find(
  (company) =>
    company.status === 'board' && company.provider === 'ashby' && company.domain && company.careers,
);
if (selected?.status !== 'board') {
  throw new Error('The table journey needs a company with a readable board.');
}
const employer = selected;
const boardUrl = Boards.boardUrlOf({
  provider: employer.provider,
  name: employer.board,
  eu: false,
  postingId: '',
});
const adyen = companies.find((company) => company.name === 'Adyen');
if (adyen?.status !== 'board') {
  throw new Error('The table journey needs Adyen with a readable board.');
}
const adyenBoardUrl = Boards.boardUrlOf({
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
  const directoryRows = directoryTable
    .locator('tbody > tr')
    .filter({ has: page.locator('a[href^="/studio/companies/"]') });
  await expect(directoryTable).toBeVisible();

  await ensureFiltersOpen(page, 'Company size');
  await page.getByLabel('Company size', { exact: true }).selectOption('enterprise');
  await expect(page.getByText(/Showing \d+ of \d+ companies/u)).toBeVisible();
  const sizeHead = directoryTable.getByRole('columnheader', { name: 'Size' });
  if (await sizeHead.isVisible()) {
    await sizeHead.getByRole('button', { name: 'Size' }).click();
    await expect(sizeHead).toHaveAttribute('aria-sort', 'descending');
  } else {
    await page.getByLabel('Sort companies', { exact: true }).selectOption('size');
  }
  await page.getByRole('button', { name: 'Clear filters' }).click();

  const companyHead = directoryTable.getByRole('columnheader', { name: 'Company' });
  await companyHead.getByRole('button', { name: 'Company' }).click();
  await expect(companyHead).toHaveAttribute('aria-sort', 'ascending');

  await page.getByLabel('Search companies', { exact: true }).fill(employer.domain);
  expect(employerReads).toBe(0);

  const expandBtn = page.getByRole('button', {
    name: `Expand openings for ${employer.name}`,
    exact: true,
  });
  await expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
  await expandBtn.click();
  expect(employerReads).toBe(1);
  await expect(
    page.getByRole('button', { name: `Collapse openings for ${employer.name}`, exact: true }),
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
  await expect(nestedTable.getByText('In Jobs', { exact: true })).toBeVisible();
  await expect(
    nestedTable.getByRole('link', { name: 'Senior Engineer', exact: true }),
  ).toHaveAttribute('href', /\/studio\/jobs\/[^/?#]+$/u);

  await page.getByRole('button', { name: `Watch company ${employer.name}`, exact: true }).click();
  await expect(
    page.getByRole('button', { name: `Stop watching ${employer.name}`, exact: true }),
  ).toBeVisible();
  await page.getByLabel('Search companies', { exact: true }).fill('');
  await ensureFiltersOpen(page, 'Watched');
  await page.getByLabel('Watched', { exact: true }).selectOption('yes');
  await expect(
    directoryTable.getByRole('button', { name: /^(?:Expand|Collapse) openings for /u }),
  ).toHaveCount(1);
  await expect(page.getByText('Showing 1 of 1 company')).toBeVisible();
  await expect(directoryTable).toContainText(employer.name);

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await companyHead.getByRole('button', { name: 'Company' }).click();
  await expect(companyHead).toHaveAttribute('aria-sort', 'ascending');
  await expect(directoryRows).toHaveCount(25);
  await expect(page.getByText(/Showing 25 of /u)).toBeVisible();
  await loadMoreRows(page, directoryRows, 50);
  await expect(page.getByText(/Showing 50 of /u)).toBeVisible();
  await page
    .getByRole('button', { name: `Expand openings for ${adyen.name}`, exact: true })
    .click();
  expect(adyenReads).toBe(1);
  await expect(page.getByRole('table', { name: `${adyen.name} jobs` })).toContainText(
    'Senior Software Engineer, Payments',
  );
  await expect(page.getByText(/Showing 50 of /u)).toBeVisible();

  const other = companies.find(
    (company) => company.status === 'other-ats' && company.provider === 'workday',
  );
  if (other?.status !== 'other-ats') {
    throw new Error('The table journey needs an external board.');
  }
  await page.getByLabel('Search companies', { exact: true }).fill(other.domain);
  await page
    .getByRole('button', { name: `Expand openings for ${other.name}`, exact: true })
    .click();
  await expect(page.getByText('Workday does not publish a public JSON feed here.')).toBeVisible();
  expect(employerReads).toBe(1);
  expect(adyenReads).toBe(1);
});

test('search and filter indexed Available jobs across companies, add one to Jobs, and see inline previews on Companies', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);
  const opening = {
    boardId: `greenhouse:${adyen.board}`,
    boardUrl: adyenBoardUrl,
    companyName: adyen.name,
    id: 'adyen-staff-k8s',
    title: 'Staff Platform Engineer, Kubernetes',
    department: 'Engineering',
    place: 'Remote, EU',
    workplace: 'Remote',
    postedAt: '2026-12-11T10:00:00.000Z',
    pay: '220,000–260,000 EUR',
    url: `${adyenBoardUrl}/jobs/adyen-staff-k8s`,
    isSoftware: true,
    checkedAt: '2026-12-11T12:00:00.000Z',
  };

  await page.route('**/studio/boards/search?**', async (route) => {
    const url = new URL(route.request().url());
    const mode = url.searchParams.get('mode');
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const matchesQuery =
      !q ||
      opening.title.toLowerCase().includes(q) ||
      opening.companyName.toLowerCase().includes(q) ||
      q.includes('kubernetes');
    const matchesRemote =
      (url.searchParams.get('workplace') ?? 'all') === 'all' ||
      url.searchParams.get('workplace') === 'Remote';
    const matchesPay = url.searchParams.get('hasPay') !== 'true' || opening.pay !== '';
    const hit = matchesQuery && matchesRemote && matchesPay;

    if (mode === 'companies') {
      await route.fulfill({
        json: {
          indexedBoards: 1,
          indexedOpenings: 1,
          indexedSweOpenings: 1,
          totalMatchingOpenings: hit ? 1 : 0,
          indexedBoardIds: [opening.boardId],
          matches: hit
            ? [
                {
                  boardId: opening.boardId,
                  boardUrl: adyenBoardUrl,
                  matchingCount: 1,
                  matchingSweCount: 1,
                  newestMatchAt: opening.postedAt,
                  workplaces: ['Remote'],
                  paySummary: opening.pay,
                  sampleOpenings: [
                    {
                      id: opening.id,
                      title: opening.title,
                      place: opening.place,
                      workplace: opening.workplace,
                      postedAt: opening.postedAt,
                      pay: opening.pay,
                      url: opening.url,
                      isSoftware: true,
                    },
                  ],
                },
              ]
            : [],
        },
      });
      return;
    }

    await route.fulfill({
      json: {
        total: hit ? 1 : 0,
        totalBoards: hit ? 1 : 0,
        indexedBoards: 1,
        indexedOpenings: 1,
        indexedSweOpenings: 1,
        page: 0,
        pageSize: 25,
        openings: hit ? [opening] : [],
      },
    });
  });

  await page.goto('/studio/companies');
  await page
    .getByRole('tablist', { name: 'Discovery view' })
    .getByRole('tab', { name: 'Available jobs' })
    .click();

  const jobsTable = page.getByRole('table', { name: 'Available jobs' });
  await expect(jobsTable).toBeVisible();
  await expect(jobsTable).toContainText(opening.title);
  await expect(jobsTable).toContainText(opening.pay);

  await ensureFiltersOpen(page, 'Workplace');
  await page.getByRole('switch', { name: 'Software roles only', exact: true }).click();
  await page.getByRole('switch', { name: 'Has pay listed', exact: true }).click();
  await page.getByLabel('Workplace', { exact: true }).selectOption('Remote');
  await page.getByLabel('Search available jobs', { exact: true }).fill('Kubernetes');
  await page.getByLabel('Search available jobs', { exact: true }).press('Enter');

  await expect(jobsTable).toContainText(opening.title);
  await accessible(page, 'available jobs discovery view');

  await jobsTable
    .getByRole('button', { name: `Add to Jobs, ${opening.title} at ${adyen.name}`, exact: true })
    .click();
  await expect(jobsTable.getByText('In Jobs', { exact: true })).toBeVisible();
  await expect(jobsTable.getByRole('link', { name: opening.title, exact: true })).toHaveAttribute(
    'href',
    /\/studio\/jobs\/[^/?#]+$/u,
  );

  await page
    .getByRole('tablist', { name: 'Discovery view' })
    .getByRole('tab', { name: 'Companies' })
    .click();
  const directoryTable = page.getByRole('table', { name: 'Company directory' });
  await expect(directoryTable).toContainText(adyen.name);
  await expect(directoryTable).toContainText(opening.title);
});
