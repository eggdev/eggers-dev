/**
 * company-directory: Browse the Companies data table, expand inline nested org jobs,
 * filter/sort/watch employers, save roles to Jobs, and track the same job after returning.
 * Contract: WatchedCompany, BoardIndex, jobs/add-company
 * Entry: Companies in the Studio sidebar or phone tab bar.
 * Isolation and cleanup: a fresh dev organization. Board responses are fixed at the HTTP boundary.
 */
import { readFileSync } from 'node:fs';

import * as Fixtures from '@features/studio/journeys/company-fixtures';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import * as Boards from '@repo/jobs/contract/boards';
import * as Companies from '@repo/jobs/contract/companies';
import { accessible } from '@repo/journeys/testing/a11y';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { test } from '@repo/journeys/testing/test';

const companies = Companies.companiesOf(
  readFileSync('packages/jobs/contract/companies.txt', 'utf-8'),
);
const selected = companies.find(
  (company) =>
    company.status === 'board' && company.provider === 'ashby' && company.domain && company.careers,
);
if (selected?.status !== 'board') {
  throw new Error('The directory journey needs a company with a readable board.');
}
const employer = selected;
const boardUrl = `https://jobs.ashbyhq.com/${employer.board}`;
const openings = Fixtures.openingsAt(boardUrl);

function directoryRows(page: Page) {
  return page
    .getByRole('table', { name: 'Company directory' })
    .locator('tbody > tr')
    .filter({ has: page.locator('a[href^="/studio/companies/"]') });
}

async function openEmployer(page: Page) {
  await page.getByLabel('Search companies').fill(employer.domain);
  await page
    .getByRole('table', { name: 'Company directory' })
    .getByRole('link', { name: employer.name })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: employer.name, exact: true })).toBeVisible();
}

test('open an organization from the sidebar or phone tabs and browse its current jobs', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);
  let reads = 0;
  await page.route('**/studio/boards/openings?**', async (route) => {
    expect(new URL(route.request().url()).searchParams.get('url')).toBe(boardUrl);
    reads++;
    await route.fulfill({ json: { openings, checkedAt: '2026-12-05T12:00:00Z' } });
  });
  await page.goto('/studio/jobs');
  const places = page.getByRole('navigation', { name: 'Places' });
  const tab = places.getByRole('link', { name: 'Companies', exact: true });
  await tab.click();
  await expect(page).toHaveURL(/\/studio\/companies$/u);
  await expect(tab).toHaveAttribute('aria-current', 'page');
  const rows = directoryRows(page);
  await expect(rows).toHaveCount(25);
  await expect(
    page.getByText(`Showing 25 of ${companies.length.toLocaleString('en-US')} companies`),
  ).toBeVisible();
  const firstHref = await rows.first().getByRole('link').first().getAttribute('href');
  await Fixtures.loadMoreRows(page, rows, 50);
  expect(await rows.first().getByRole('link').first().getAttribute('href')).toBe(firstHref);
  await expect(
    page.getByText(`Showing 50 of ${companies.length.toLocaleString('en-US')} companies`),
  ).toBeVisible();
  const search = page.getByLabel('Search companies', { exact: true });
  await search.fill('no-company-here.invalid');
  await expect(page.getByText('No matching companies')).toBeVisible();
  await search.fill(employer.domain.toUpperCase());
  await accessible(page, 'company directory search');
  expect(reads).toBe(0);
  await page
    .getByRole('table', { name: 'Company directory' })
    .getByRole('link', { name: employer.name })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: employer.name, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: employer.domain })).toHaveAttribute(
    'href',
    `https://${employer.domain}`,
  );
  await expect(page.getByRole('link', { name: 'Ashby jobs' })).toHaveAttribute('href', boardUrl);
  if (employer.careers !== boardUrl) {
    await expect(page.getByRole('link', { name: 'Careers', exact: true })).toHaveAttribute(
      'href',
      employer.careers,
    );
  }
  const table = page.getByRole('table', { name: 'Company openings' });
  const roles = table.getByRole('row').filter({ has: page.getByRole('cell') });
  await expect(roles.first().getByRole('link')).toHaveText('Senior Engineer');
  await expect(roles.last()).toContainText('Unknown');
  await Fixtures.ensureFiltersOpen(page, 'Sort openings');
  // The labels need full contrast even on the first visible frame of the panel.
  const trigger = page.getByRole('button', { name: /^Filters/u });
  const panelId = await trigger.getAttribute('aria-controls');
  const panel = page.locator(`[id="${panelId}"]`);
  await expect(panel).toBeVisible();
  await expect(panel).not.toHaveCSS('transition-property', /\b(?:opacity|all)\b/u);
  await page.getByLabel('Sort openings').press('ArrowDown');
  await expect(page.getByLabel('Sort openings')).toHaveValue('oldest');
  await expect(roles.first().getByRole('link')).toHaveText('Product Designer');
  await expect(roles.last().getByRole('link')).toHaveAttribute('href', `${boardUrl}/support`);
  await page.getByLabel('Department', { exact: true }).press('ArrowDown');
  await expect(page.getByLabel('Department', { exact: true })).toHaveValue('Design');
  await expect(roles).toHaveCount(1);
  await page.getByLabel('Workplace', { exact: true }).press('End');
  await expect(page.getByLabel('Workplace', { exact: true })).toHaveValue('Remote');
  await expect(page.getByText(/No openings match these filters/u)).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByLabel('Search openings').fill('engineer London');
  await expect(roles).toHaveCount(2);
  await Fixtures.ensureFiltersOpen(page, 'Listed');
  await page.getByLabel('Listed', { exact: true }).press('End');
  await expect(page.getByLabel('Listed', { exact: true })).toHaveValue('unknown');
  await expect(roles).toHaveCount(1);
  await expect(roles.first()).toContainText('Support Engineer');
  expect(reads).toBe(1);
  await accessible(page, 'company profile with openings');
  const detailUrl = page.url();
  const jobs = places.getByRole('link', { name: /^Jobs\b/u });
  await jobs.click();
  await expect(jobs).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(/\/studio\/jobs$/u);
  await tab.click();
  await expect(page).toHaveURL(detailUrl);
  await expect(page.getByRole('button', { name: 'Refresh openings' })).toBeEnabled();
  await Fixtures.ensureFiltersOpen(page, 'Listed');
  await expect(page.getByLabel('Listed', { exact: true })).toHaveValue('unknown');
  await expect(roles).toHaveCount(1);
  const beforeRefresh = reads;
  await page.getByRole('button', { name: 'Refresh openings' }).click();
  await expect.poll(() => reads).toBeGreaterThan(beforeRefresh);
  await expect(page.getByRole('button', { name: 'Refresh openings' })).toBeEnabled();
  await expect(page.getByLabel('Search openings')).toHaveValue('engineer London');
  await expect(roles.first()).toContainText('Support Engineer');
  // Opening filters are URL-synced, so reload preserves them.
  await page.reload();
  await expect(page).toHaveURL(detailUrl);
  await expect(page.getByLabel('Search openings')).toHaveValue('engineer London');
  await Fixtures.ensureFiltersOpen(page, 'Listed');
  await expect(page.getByLabel('Listed', { exact: true })).toHaveValue('unknown');
  await expect(roles).toHaveCount(1);
  await expect(roles.first()).toContainText('Support Engineer');
});

test('distinguish a board failure, a board with no openings and an employer without a feed', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);
  let available = false;
  await page.route('**/studio/boards/openings?**', async (route) => {
    await route.fulfill(
      available
        ? { json: { openings: [], checkedAt: '2026-12-05T12:00:00Z' } }
        : { status: 502, json: { reason: 'The job board did not answer.' } },
    );
  });
  await page.goto('/studio/companies');
  const directoryTable = page.getByRole('table', { name: 'Company directory' });
  await page.getByLabel('Search companies').fill(employer.domain);
  await directoryTable.getByRole('link', { name: employer.name }).first().click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'The job board is unavailable' }),
  ).toBeVisible();
  available = true;
  await page.getByRole('button', { name: 'Retry openings' }).click();
  await expect(page.getByText('The employer currently lists no openings.')).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Places' })
    .getByRole('link', { name: 'Companies' })
    .click();
  const other = companies.find(
    (company) => company.status === 'other-ats' && company.provider === 'smartrecruiters',
  );
  if (other?.status !== 'other-ats') {
    throw new Error('The directory journey needs an external board.');
  }
  await page.getByLabel('Search companies').fill(other.domain);
  await directoryTable.getByRole('link', { name: other.name }).first().click();
  await expect(page.getByRole('link', { name: 'SmartRecruiters jobs' })).toHaveAttribute(
    'href',
    other.url,
  );
  await expect(page.getByRole('region', { name: 'Current openings' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Watch company' })).toHaveCount(0);
  await page.goto('/studio/companies/does-not-exist');
  await expect(page.getByText('This company could not be found in the directory.')).toBeVisible();
});

test('read and watch a Workday board from its directory detail', async ({
  page,
  baseURL,
}, info) => {
  const company = companies.find((entry) => entry.domain === 'bankofamerica.com');
  const board = company?.status === 'other-ats' ? Boards.boardOf(company.url) : undefined;
  if (company?.status !== 'other-ats' || board?.provider !== 'workday') {
    throw new Error('The directory journey needs a readable Workday board.');
  }
  const url = Boards.boardUrlOf(board);
  const opening = {
    id: '/job/Charlotte/Platform-Engineer_R101',
    title: 'Platform Engineer',
    place: 'Charlotte',
    department: 'Engineering',
    workplace: 'Hybrid',
    postedAt: '2026-12-05T12:00:00Z',
    url: Boards.postingUrlOf(board, '/job/Charlotte/Platform-Engineer_R101'),
  };
  await ownOrganization(page.context(), baseURL);
  await page.route('**/studio/boards/openings?**', async (route) => {
    expect(new URL(route.request().url()).searchParams.get('url')).toBe(url);
    await route.fulfill({ json: { openings: [opening], checkedAt: opening.postedAt } });
  });
  await page.goto('/studio/companies');
  await page.getByLabel('Search companies').fill(company.domain);
  await page
    .getByRole('table', { name: 'Company directory' })
    .getByRole('link', { name: company.name })
    .click();
  await expect(page.getByRole('link', { name: 'Workday jobs' })).toHaveAttribute(
    'href',
    company.url,
  );
  await expect(
    page
      .getByRole('table', { name: 'Company openings' })
      .getByRole('link', { name: opening.title }),
  ).toHaveAttribute('href', opening.url);
  await page.getByRole('button', { name: 'Watch company' }).click();
  await expect(page.getByText('Watching in Studio')).toBeVisible();
  await page.screenshot({ path: info.outputPath('workday-company.png') });
  await page.reload();
  await page.getByRole('button', { name: 'Stop watching' }).click();
  await expect(page.getByText('Watching in Studio')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Watch company' })).toBeEnabled();
});

test('an employer from Studio links its tracked opening back to the saved job', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);
  await page.goto('/studio/jobs/add');
  await page.getByLabel('Title', { exact: true }).fill('Transit planner');
  await page.getByLabel('Company', { exact: true }).fill('Fernwick Transit Cooperative');
  await page.getByRole('textbox', { name: 'Place', exact: true }).fill('Oslo');
  await page.getByRole('button', { name: 'Add job', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Transit planner' })).toBeVisible();
  const jobUrl = page.url();
  await page
    .getByRole('navigation', { name: 'Places' })
    .getByRole('link', { name: 'Companies' })
    .click();
  await page.getByLabel('Search companies').fill('Fernwick Transit');
  await page
    .getByRole('table', { name: 'Company directory' })
    .getByRole('link', { name: 'Fernwick Transit Cooperative', exact: true })
    .click();
  const row = page
    .getByRole('table', { name: 'Company openings' })
    .getByRole('row', { name: /Transit planner/u });
  await expect(row).toContainText('Oslo');
  await expect(row).toContainText('Unknown');
  await row.getByRole('link').click();
  await expect(page).toHaveURL(jobUrl);
});

test('a board opening links to the application the owner previously entered by hand', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);
  await page.route('**/studio/boards/openings?**', (route) =>
    route.fulfill({ json: { openings, checkedAt: '2026-12-05T12:00:00Z' } }),
  );
  await page.goto('/studio/jobs/add');
  await page.getByLabel('Title', { exact: true }).fill('Sr. Engineer');
  await page.getByLabel('Company', { exact: true }).fill(employer.name);
  await page.getByRole('button', { name: 'Add job', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sr. Engineer' })).toBeVisible();
  const original = page.url();
  await page.getByLabel('Stage', { exact: true }).selectOption({ label: 'Applied' });
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Places' })
    .getByRole('link', { name: 'Companies', exact: true })
    .click();
  await openEmployer(page);
  const row = page
    .getByRole('table', { name: 'Company openings' })
    .getByRole('row', { name: /Senior Engineer/u });
  await expect(row).toContainText('In Jobs');
  await expect(row.getByRole('button', { name: /^Add to Jobs\b/u })).toHaveCount(0);
  await row.getByRole('link', { name: 'Senior Engineer', exact: true }).click();
  await expect(page).toHaveURL(original);
  await expect(page.getByLabel('Stage', { exact: true })).toHaveValue('Applied');
});

test('add a live company opening to Jobs and keep its tracking state when returning', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);
  const opening = {
    ...openings[0],
    id: 'employer-hosted',
    title: 'Directory Platform Engineer',
    url: `https://${employer.domain}/careers/directory-platform-engineer`,
  };
  let reads = 0;
  await page.route('**/studio/boards/openings?**', async (route) => {
    expect(new URL(route.request().url()).searchParams.get('url')).toBe(boardUrl);
    reads++;
    await route.fulfill({ json: { openings: [opening], checkedAt: '2026-12-05T12:00:00Z' } });
  });
  await page.goto('/studio/companies');
  await openEmployer(page);
  const companyUrl = page.url();
  const row = page
    .getByRole('table', { name: 'Company openings' })
    .getByRole('row', { name: /Directory Platform Engineer/u });
  const title = row.getByRole('link', { name: opening.title, exact: true });
  await expect(title).toHaveAttribute('href', opening.url);
  const add = row.getByRole('button', { name: /^Add to Jobs\b/u });
  await expect(add).toBeVisible();
  await expect(add).toHaveText('Add to Jobs');
  await add.click();
  await expect(title).toHaveAttribute('href', /\/studio\/jobs\/[^/?#]+$/u);
  const jobHref = await title.getAttribute('href');
  if (!jobHref) {
    throw new Error('The saved opening needs a Studio job link.');
  }
  await expect(add).toHaveCount(0);

  const places = page.getByRole('navigation', { name: 'Places' });
  await places.getByRole('link', { name: /^Jobs\b/u }).click();
  const stages = page.getByRole('navigation', { name: 'Job stages' });
  await stages.getByRole('button', { name: /^Found\b/u }).click();
  const jobs = page.getByRole('list', { name: 'Jobs' });
  await expect(jobs.getByRole('listitem')).toHaveCount(1);
  const savedTitle = jobs.getByRole('link').filter({ hasText: opening.title });
  await expect(savedTitle).toHaveAttribute('href', jobHref);
  await expect(jobs).toContainText(employer.name);
  await expect(jobs).toContainText('London');
  const stage = jobs.getByLabel(`Stage of ${opening.title}`, { exact: true });
  await expect(stage).toHaveValue('Found');
  await stage.selectOption({ label: 'Saved' });
  await expect(page.getByText('No jobs match these filters', { exact: true })).toBeVisible();
  await stages.getByRole('button', { name: /^Saved\b/u }).click();
  await page.getByRole('list', { name: 'Jobs' }).getByRole('link').click();
  await expect(page).toHaveURL(new URL(jobHref, baseURL).href);
  await expect(page.getByRole('heading', { name: opening.title, exact: true })).toBeVisible();
  await expect(page.getByLabel('Stage', { exact: true })).toHaveValue('Saved');
  await expect(page.getByRole('link', { name: 'Open the posting', exact: true })).toHaveAttribute(
    'href',
    opening.url,
  );
  await page.getByLabel('Stage', { exact: true }).selectOption({ label: 'Applied' });
  await expect(page.getByRole('heading', { name: 'Application', exact: true })).toBeVisible();
  await page.getByLabel('How I applied', { exact: true }).selectOption({ label: 'Referral' });
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Stage', { exact: true })).toHaveValue('Applied');
  await expect(page.getByLabel('How I applied', { exact: true })).toHaveValue('referral');

  await places.getByRole('link', { name: 'Companies', exact: true }).click();
  await openEmployer(page);
  await expect(page).toHaveURL(companyUrl);
  await expect(title).toHaveAttribute('href', jobHref);
  await expect(add).toHaveCount(0);
  const beforeRefresh = reads;
  await page.getByRole('button', { name: 'Refresh openings', exact: true }).click();
  await expect.poll(() => reads).toBeGreaterThan(beforeRefresh);
  await expect(page.getByRole('button', { name: 'Refresh openings', exact: true })).toBeEnabled();
  await expect(title).toHaveAttribute('href', jobHref);
  await expect(add).toHaveCount(0);
  await title.click();
  await expect(page).toHaveURL(new URL(jobHref, baseURL).href);
  await expect(page.getByLabel('Stage', { exact: true })).toHaveValue('Applied');
  await expect(page.getByLabel('How I applied', { exact: true })).toHaveValue('referral');
  await places.getByRole('link', { name: /^Jobs\b/u }).click();
  await stages.getByRole('button', { name: /^All\b/u }).click();
  const all = page.getByRole('list', { name: 'Jobs' });
  await expect(all.getByRole('listitem')).toHaveCount(1);
  await expect(all.getByRole('link')).toHaveAttribute('href', jobHref);
  await expect(all.getByLabel(`Stage of ${opening.title}`, { exact: true })).toHaveValue('Applied');
});

test('URL-synced filters and tabs persist across reload on Jobs, Applications, and Project', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);

  // Jobs filters survive reload.
  await page.goto('/studio/jobs');
  const stages = page.getByRole('navigation', { name: 'Job stages' });
  await stages.getByRole('button', { name: /^Saved\b/u }).click();
  await page.getByLabel('Recommendation', { exact: true }).selectOption('Apply');
  await page.getByLabel('Sort by', { exact: true }).selectOption('newest');
  const jobSearch = page.getByLabel('Search jobs', { exact: true });
  await jobSearch.fill('Platform');
  await jobSearch.press('Enter');
  await page.getByRole('button', { name: /^Filters/u }).click();
  await page.getByRole('button', { name: '24h', exact: true }).click();
  await expect(page).toHaveURL(/stage=saved/u);
  await expect(page).toHaveURL(/pick=Apply/u);
  await expect(page).toHaveURL(/order=newest/u);
  await expect(page).toHaveURL(/q=Platform/u);
  await expect(page).toHaveURL(/posted=24h/u);
  await page.reload();
  await expect(stages.getByRole('button', { name: /^Saved\b/u })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByLabel('Recommendation', { exact: true })).toHaveValue('Apply');
  await expect(page.getByLabel('Sort by', { exact: true })).toHaveValue('newest');
  await expect(page.getByLabel('Search jobs', { exact: true })).toHaveValue('Platform');
  await expect(page.getByRole('button', { name: '24h', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Applications status tab survives reload.
  await page.goto('/studio/jobs/applications');
  const statusTabs = page.getByRole('tablist', { name: 'Application status' });
  await statusTabs.getByRole('tab', { name: /^Interviewing/u }).click();
  await expect(page).toHaveURL(/status=interviewing/u);
  await page.reload();
  await expect(statusTabs.getByRole('tab', { name: /^Interviewing/u })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // Project tab survives reload.
  await page.goto('/studio/bank');
  await page.getByRole('button', { name: 'Add your first role' }).click();
  await page.getByLabel('Employer', { exact: true }).fill('Northwind Labs');
  await page.getByLabel('Title', { exact: true }).fill('Staff Engineer');
  await page.getByLabel('Employer', { exact: true }).click();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add a project' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Query engine');
  await page.getByLabel('Name', { exact: true }).blur();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Technologies', exact: true }).click();
  await expect(page).toHaveURL(/tab=technologies/u);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Technologies', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByLabel('Add a technology', { exact: true })).toBeVisible();
});
