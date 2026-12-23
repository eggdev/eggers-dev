/**
 * large-dataset-scale: Companies directory (1,599 rows) and Jobs (2,000 rows via query API) stay bounded, paginate cleanly, search via FTS5, and keep heavy records off the `/sync` stream.
 * State: retained
 * Contract: BoardIndex, Job, StudioPulse
 * Actor and platform: the dev owner in one browser context, web
 * Entry: `/studio/companies` and `/studio/jobs`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: a fresh dev organization; `/studio/query/jobs` uses a controlled 2,000-row paginated fixture while `/studio/companies` and `/sync` hit the live server.
 * Budget: 30 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open `/studio/companies` | Renders `Showing 25 of 1,5xx companies` (bounded DOM `25` rows) and zero heavy models on `/sync` | DOM count, text, and WebSocket assertions |
 * | Load more companies and search `Adyen` | Appends rows 25 -> 50 (`Showing 50 of`), then filters to `Adyen` | DOM count and text assertions |
 * | Open `/studio/jobs` with a 2,000-job paginated API response | Renders `25` rows, appends to `50` with `cursor=page-2` via `Show more`/sentinel, and sends `q=Distributed` on search | DOM count and query URL assertions |
 *
 * Failure condition: more than 25 rows render at once, pagination omits cursors, search skips `q`, or any heavy model appears in `/sync`.
 * Driver: `mise exec -- bun run journey large-dataset-scale`
 * Evidence: Playwright list output and trace in `test-results/journeys/` on failure
 * Limits: `/studio/mcp` requires a Cloudflare Access service token even in dev, so the 2,500-job SQLite latency proof runs in `packages/jobs/repo/studio-jobs-query.scale.test.ts` while this journey proves live `/studio/companies`, `/sync` slimness, and browser rendering over 2,000 jobs.
 */
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { test } from '@repo/journeys/testing/test';

async function loadMoreRows(page: Page, rows: Locator, expectedCount: number) {
  await expect(page.getByRole('button', { name: 'Show more', exact: true })).toBeVisible();
  const sentinel = page.locator('[data-infinite-sentinel]');
  await expect(sentinel).toBeAttached();
  await sentinel.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(rows).toHaveCount(expectedCount);
}

const heavyModels = [
  'Job',
  'Fit',
  'Resume',
  'InterviewPrep',
  'Contact',
  'JobContact',
  'BoardSummary',
  'CompanyApplyGuide',
];

function jobFixture(index: number) {
  return {
    id: `scale-${String(index).padStart(4, '0')}`,
    company: index % 20 === 0 ? 'Quillfeather Systems' : `Company ${index}`,
    companyId: `comp-${index % 50}`,
    title: index === 0 ? 'Principal Distributed Systems Engineer' : `Engineer ${index}`,
    place: 'Remote',
    url: `https://example.test/jobs/${index}`,
    source: 'pull',
    foundBy: '',
    stage: 'Found',
    listed: true,
    readState: 'done',
    readProblem: '',
    pay: '',
    workplace: 'Remote',
    department: 'Engineering',
    foundAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    postedAt: '2026-12-01T00:00:00.000Z',
    closesAt: '',
    appliedAt: '',
    appliedVia: '',
    followUpAt: '',
    promptAlertCount: 0,
    contactCount: 0,
    fit: null,
  };
}

test('large datasets stay bounded, cursor-paginated, FTS-searchable, and off /sync', async ({
  page,
  baseURL,
}) => {
  await ownOrganization(page.context(), baseURL);
  const leakedHeavy: string[] = [];
  page.on('websocket', (socket) => {
    if (!socket.url().includes('/sync')) {
      return;
    }
    socket.on('framereceived', (frame) => {
      const payload = typeof frame.payload === 'string' ? frame.payload : '';
      for (const model of heavyModels) {
        if (payload.includes(`"model":"${model}"`)) {
          leakedHeavy.push(model);
        }
      }
    });
  });

  await page.goto('/studio/companies');
  const companyRows = page
    .getByRole('table', { name: 'Company directory' })
    .locator('tbody > tr')
    .filter({ has: page.locator('a[href^="/studio/companies/"]') });
  await expect(page.getByText(/Showing 25 of 1,\d{3} compan/u)).toBeVisible();
  await expect(companyRows).toHaveCount(25);
  const firstCompanyHref = await companyRows.first().getByRole('link').first().getAttribute('href');

  await loadMoreRows(page, companyRows, 50);
  await expect(page.getByText(/Showing 50 of 1,\d{3} compan/u)).toBeVisible();
  expect(await companyRows.first().getByRole('link').first().getAttribute('href')).toBe(
    firstCompanyHref,
  );

  await page.getByLabel('Search companies').fill('Adyen');
  await expect(page.getByRole('link', { name: /Adyen/u }).first()).toBeVisible();

  const seenQueries: URL[] = [];
  await page.route('**/studio/query/jobs**', async (route) => {
    const url = new URL(route.request().url());
    seenQueries.push(url);
    const q = (url.searchParams.get('q') ?? '').trim();
    const cursor = url.searchParams.get('cursor');
    const stageCounts = {
      Found: 2000,
      Saved: 0,
      Applied: 0,
      Interviewing: 0,
      Offer: 0,
      Closed: 0,
    };
    if (q) {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          jobs: [jobFixture(0)],
          nextCursor: null,
          total: 1,
          stageCounts: { ...stageCounts, Found: 1 },
          alertCount: 0,
        }),
      });
      return;
    }
    const start = cursor === 'page-2' ? 25 : 0;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        jobs: globalThis.Array.from({ length: 25 }, (_, offset) => jobFixture(start + offset)),
        nextCursor: start === 0 ? 'page-2' : null,
        total: 2000,
        stageCounts,
        alertCount: 0,
      }),
    });
  });

  await page.goto('/studio/jobs');
  const jobRows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  await expect(
    page.getByRole('link', { name: 'Principal Distributed Systems Engineer' }),
  ).toBeVisible();
  await expect(jobRows).toHaveCount(25);
  await expect(page.getByText('Showing 25 of 2,000 jobs')).toBeVisible();

  await loadMoreRows(page, jobRows, 50);
  await expect(page.getByText('Showing 50 of 2,000 jobs')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Principal Distributed Systems Engineer' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /^Engineer 25\b/u })).toBeVisible();
  expect(seenQueries.some((url) => url.searchParams.get('cursor') === 'page-2')).toBe(true);

  const searchJobs = page.getByLabel('Search jobs');
  await searchJobs.fill('Distributed');
  await searchJobs.press('Enter');
  await expect
    .poll(() => seenQueries.some((url) => url.searchParams.get('q') === 'Distributed'))
    .toBe(true);
  await expect(
    page.getByRole('link', { name: 'Principal Distributed Systems Engineer' }),
  ).toBeVisible();
  expect(leakedHeavy).toEqual([]);
});
