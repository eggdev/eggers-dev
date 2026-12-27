import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

export async function loadMoreRows(page: Page, rows: Locator, expectedCount: number) {
  await expect(page.getByRole('button', { name: 'Show more', exact: true })).toBeVisible();
  const sentinel = page.locator('[data-infinite-sentinel]');
  await expect(sentinel).toBeAttached();
  await sentinel.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(rows).toHaveCount(expectedCount);
}

export async function ensureFiltersOpen(page: Page, controlLabel: string) {
  const control = page.getByLabel(controlLabel, { exact: true });
  if (!(await control.isVisible())) {
    await page.getByRole('button', { name: /^Filters/u }).click();
  }
  await expect(control).toBeVisible();
}

export function openingsAt(boardUrl: string) {
  return [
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
}
