/**
 * linkedin: The owner opens LinkedIn from Profile, requests a draft and copies confirmed skills.
 * State: retained
 * Contract: LinkedIn, jobs/write-linkedin, jobs/edit-linkedin
 * Actor and platform: the dev owner, web
 * Entry: /studio/profile
 * Prerequisites: dev servers and Chromium. The dev model may be off.
 * Isolation and cleanup: the journey owns a dev organization; the runner stops its servers.
 * Budget: 90 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open LinkedIn from Profile and request a write with an empty bank | The editor reports a failed write and Profile follows it | route, failure, and sync assertions |
 * | Confirm a technology on a public project and copy skills | The actual clipboard receives the technology name | clipboard assertion and screenshot |
 *
 * Failure condition: Profile cannot open the editor, the write leaves no result, or Copy skills copies the wrong text.
 * Driver: `mise exec -- bun run journey linkedin`
 * Evidence: Playwright assertions and editor screenshot attached to the run.
 * Limits: job and editor tests exercise generated drafts and inline changes with a scripted model.
 */
import { expect } from '@playwright/test';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { test } from '@repo/journeys/testing/test';

test('the owner opens LinkedIn, sees the write result and copies a confirmed skill', async ({
  baseURL,
  browserName,
  context,
  page,
}) => {
  await ownOrganization(context, baseURL);
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  await page.goto('/studio/profile');
  const outputs = page.getByRole('region', { name: 'Published outputs' });
  const linkedinRow = outputs.getByRole('link', { name: /LinkedIn/u });
  await expect(linkedinRow).toContainText('Not written yet');
  await linkedinRow.click();
  await expect(page).toHaveURL(/\/studio\/profile\/linkedin$/u);
  await expect(page.getByRole('heading', { name: 'LinkedIn', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Write LinkedIn copy', exact: true }).click();
  await expect(page.getByText('Failed', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText(/not connected|fact/iu);
  await page.getByRole('link', { name: 'Profile', exact: true }).first().click();
  await expect(linkedinRow).toContainText('Failed');

  const field = (label: string) =>
    page.getByLabel(label, { exact: true }).filter({ visible: true });
  const saved = page.getByText('All changes saved', { exact: true }).filter({ visible: true });
  await page.goto('/studio/bank');
  await page.getByRole('button', { name: 'Add your first role' }).click();
  await field('Employer').fill('Quillfeather Systems');
  await field('Title').fill('Platform Engineer');
  await field('Title').blur();
  await expect(saved).toBeVisible();
  await page.getByRole('button', { name: 'Add a project' }).click();
  await field('Name').fill('Payment queue');
  await field('Name').blur();
  await expect(saved).toBeVisible();
  await page.getByRole('tab', { name: 'Technologies' }).click();
  await field('Add a technology').fill('postgresql');
  await page.getByRole('option', { name: 'PostgreSQL' }).click();
  await expect(saved).toBeVisible();

  await page.goto('/studio/profile/linkedin');
  await expect(page.getByText('PostgreSQL', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Copy skills' }).click();
  await expect(page.getByText('Skills copied.')).toBeVisible();
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('PostgreSQL');
  }
  const screenshot = test.info().outputPath('linkedin-copy.png');
  await page.screenshot({ path: screenshot });
  await test.info().attach('linkedin-copy', { path: screenshot, contentType: 'image/png' });
});
