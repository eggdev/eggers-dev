/**
 * general-resume: The owner opens the general resume from Profile, and a visitor can open its PDF only while it has public lines.
 * State: retained
 * Contract: Resume, jobs/write-resume, jobs/edit-resume, jobs/save-resume-snapshot
 * Actor and platform: the dev actor in Studio and a visitor without a session, web
 * Entry: /studio/profile
 * Prerequisites: the dev servers. The default model is off. The write branch needs a connected model.
 * Isolation and cleanup: each run has its own dev organization. The runner stops its servers.
 * Budget: 120 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Set a profile name and open the resume from Profile | "Not written yet", no public PDF or link | text and HTTP assertions |
 * | With a connected model, write using one public bank fact and then edit the bullet | The fact can be cited, the edit saves, and the public PDF contains the revised text | text and PDF assertions |
 * | Mark that fact private | The very next public read hides the resume link and the PDF returns 404 | text and HTTP assertions |
 * | With no connected model, open the editor | It explains that writing needs a model, before or after a write attempt | text assertions |
 *
 * Failure condition: the named profile does not link to its editor, the download uses stale sources, or the page links to a missing PDF.
 * Driver: `mise exec -- bun run journey general-resume`
 * Evidence: Playwright assertions and editor/visitor screenshots attached to the run.
 * Limits: the scripted model and server tests prove the actual write, reword and privacy rules even when the dev stack has no connected model.
 */
import { expect } from '@playwright/test';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { test } from '@repo/journeys/testing/test';
import { extractText, getDocumentProxy } from 'unpdf';

const name = 'Robin Vale';
const fact = 'Built a payments queue. Wrote its runbook.';
const revised = 'Wrote its runbook.';

test('the general resume opens from Profile and the public PDF follows the bank', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const organization = await ownOrganization(page.context(), baseURL);
  const visitor = await browser.newContext(baseURL ? { baseURL } : {});
  await ownOrganization(visitor, baseURL, organization);
  try {
    const saved = page.getByText('All changes saved', { exact: true }).filter({ visible: true });
    const field = (label: string) =>
      page.getByLabel(label, { exact: true }).filter({ visible: true });
    await page.goto('/studio/profile');
    const outputs = page.getByRole('region', { name: 'Published outputs' });
    const resumeRow = outputs.getByRole('link', { name: /General resume/u });
    await expect(resumeRow).toContainText('Not written yet');
    await field('Name').fill(name);
    await field('Headline').click();
    await expect(saved).toBeVisible();
    await resumeRow.click();
    await expect(page).toHaveURL(/\/studio\/profile\/resume$/u);
    await expect(page.getByRole('heading', { name: 'General resume', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open public PDF' })).toHaveCount(0);

    const publicPage = await visitor.newPage();
    await publicPage.goto('/');
    await expect(publicPage.getByRole('heading', { name })).toBeVisible();
    await expect(publicPage.getByRole('link', { name: 'Resume (PDF)', exact: true })).toHaveCount(
      0,
    );
    const absent = await visitor.request.get('/resume.pdf');
    expect(absent.status()).toBe(404);

    const off = page.getByText('Resumes need the studio model, which is not connected.');
    const write = page.getByRole('button', { name: 'Write general resume', exact: true });
    const api = await visitor.request.get(
      new URL('/public/chat/status', process.env['JOURNEY_API_URL']).href,
    );
    expect(api.status()).toBe(200);
    const status: { connected: boolean } = await api.json();
    if (!status.connected) {
      await expect(off.or(write)).toBeVisible();
      if (await write.isVisible()) {
        await write.click();
        await expect(page.getByText("The studio's model is not connected.")).toBeVisible();
        await expect(page.getByText('Failed', { exact: true })).toBeVisible();
      } else {
        await expect(write).toHaveCount(0);
      }
      await expect(page.getByRole('link', { name: 'Open public PDF' })).toHaveCount(0);
      test.info().annotations.push({ type: 'model', description: 'The local model is off.' });
      await test.info().attach('general-resume-unwritten', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
      return;
    }

    await page.goto('/studio/bank');
    await page.getByRole('button', { name: 'Add your first role' }).click();
    await field('Employer').fill('Quillfeather Systems');
    await field('Title').fill('Platform Engineer');
    await field('Employer').click();
    await expect(saved).toBeVisible();
    await page.getByRole('button', { name: 'Add a project' }).click();
    await field('Name').fill('Payments queue');
    await page.getByRole('button', { name: 'Add a fact' }).click();
    await field('Fact 1').fill(fact);
    await field('Name').click();
    await expect(saved).toBeVisible();
    const project = page.url();

    await page.goto('/studio/profile/resume');
    await write.click();
    await expect(page.getByRole('link', { name: 'Open public PDF' })).toBeVisible({
      timeout: 90_000,
    });
    const line = page.getByRole('list', { name: 'Lines of Platform Engineer' });
    await line.getByRole('button', { name: 'Facts behind this line' }).click();
    await expect(
      line.getByRole('group', { name: 'Facts behind this line' }).getByText(fact),
    ).toBeVisible();
    await line.getByRole('button', { name: 'Edit bullet' }).click();
    await line.getByRole('textbox').fill(revised);
    await line.getByRole('textbox').blur();
    await expect(line.getByRole('textbox')).toHaveValue(revised);
    await line.getByRole('button', { name: 'Save bullet' }).click();
    await expect(line.getByText(revised, { exact: true })).toBeVisible({ timeout: 90_000 });
    await test.info().attach('general-resume-ready', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    await publicPage.reload();
    const download = publicPage.getByRole('link', { name: 'Resume (PDF)', exact: true });
    await expect(download).toHaveAttribute('href', '/resume.pdf');
    await test.info().attach('public-page-with-resume', {
      body: await publicPage.screenshot(),
      contentType: 'image/png',
    });
    const [pdf] = await Promise.all([
      publicPage.waitForResponse((response) => response.url().endsWith('/resume.pdf')),
      download.click(),
    ]);
    expect(pdf.status()).toBe(200);
    expect(pdf.request().isNavigationRequest()).toBe(true);
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    // Chromium hands the navigation body to its PDF viewer. Read the same URL for text extraction.
    const downloadBytes = await visitor.request.get('/resume.pdf');
    const { text } = await extractText(
      await getDocumentProxy(new Uint8Array(await downloadBytes.body())),
      {
        mergePages: true,
      },
    );
    expect(text).toContain(revised);
    expect(text).not.toContain('Built a payments queue.');

    await page.goto(project);
    await page.getByRole('button', { name: 'Keep fact 1 private' }).click();
    await expect(saved).toBeVisible();
    const hidden = await visitor.request.get('/resume.pdf');
    expect(hidden.status()).toBe(404);
    await publicPage.goto('/');
    await expect(download).toHaveCount(0);
  } finally {
    await visitor.close();
  }
});
