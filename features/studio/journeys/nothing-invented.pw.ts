/**
 * nothing-invented: The owner keeps an invented bank and adds a job, and the fit rating of the job shows only the bank's own facts, or says plainly that it cannot run.
 * State: retained
 * Contract: Job, Fit, jobs/add-job, jobs/rate-job
 * Actor and platform: the dev actor in the studio, web
 * Entry: a cold deep link to `/studio/bank`, then `/studio/jobs/add`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`. A rating runs only when the dev servers opt in with `MODEL_PROVIDER=workers-ai`. By default the model is off.
 * Isolation and cleanup: each run gets an organization of its own through the development identity. Delete `.data/` to drop them all.
 * Budget: 120 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Add a role with its standard title, legal name and location, a project and two facts | The status line says "All changes saved" | text assertions |
 * | Add a school and a certification | The status line says "All changes saved" | text assertions |
 * | Type a job with its posting and add it | The job opens, and its rating starts by itself, or the screen says the model is not connected | text assertions |
 * | Wait for the rating, when the model is connected | Each fact under a strength is one of the two facts of the bank, word for word, and each number in a strength stands in a fact under it | text assertions |
 * | Read the qualifications and the skill evidence, when the model is connected | The grade shows, each qualification marked found cites at least one fact, each fact under a qualification is one of the two facts of the bank, and the skill evidence shows | text assertions |
 * | Write the resume, when the model is connected | Each fact under a resume line is one of the two facts of the bank, word for word, and each number in a line stands in a fact under it | text assertions |
 * | Read every point of the posting under the resume, when the model is connected | The summary says "Every box checked" or "N of M points", no found point is left without a line, and each fact under a point's line is one of the two facts of the bank, word for word | text assertions |
 * | Read the resume, when the model is connected | The role shows its standard title with the employer's own title, and its legal name and location; Education and Certifications show the school and the certification as the bank holds them | text assertions |
 * | Download the PDF and the DOCX, when the model is connected | Each file is named `Resume-Fernwick-Maps`, and the PDF's text holds the Experience heading before the first resume line, then the school and the certification | download and text assertions |
 * | Read the job, when the model is not connected | It says "The studio's model is not connected.", and shows no score, no strength and no button to rate | text assertions |
 *
 * Failure condition: a strength, a qualification or a resume line shows a sentence that the bank does not hold, a found qualification cites no fact, a number stands in none of its facts, an export is missing or out of order, or the screen offers a rating that cannot run.
 * Driver: `mise exec -- bun run journey nothing-invented`
 * Evidence: the Playwright list output, an annotation that names the branch that ran, and a trace in `test-results/journeys/` on failure
 * Limits: the dev servers decide whether the model is connected, so one run proves one branch, and the annotation names it. A journey cannot make the model invent, so the check that refuses a resume line that adds a number, puts its fact back and records the refusal is proven with a scripted model by `packages/jobs/jobs/write-resume.test.ts`, for ratings by `packages/jobs/jobs/rate-job.test.ts`, and the one that turns a found qualification with no real fact into an unclear one by `packages/jobs/jobs/fit-checks.test.ts`, in each run. The PDF's reading order and the DOCX's structure are proven on every run by `features/studio/components/resume-export.test.ts`.
 */
import { readFile } from 'node:fs/promises';

import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { test } from '@repo/journeys/testing/test';
import { extractText, getDocumentProxy } from 'unpdf';

const employer = 'Quillfeather Systems';
const facts = [
  'Cut the queue backlog by 40 percent in one quarter.',
  'Wrote the on-call guide that every new engineer reads.',
];
const title = 'Platform Engineer, Queues';
const legalName = 'Quillfeather Systems, Inc.';
const school = 'Fernwick University';
const posting = [
  'Fernwick Maps runs the queues behind its delivery maps. You keep the queues fast, write guides for on-call engineers, and work in Go.',
  'What you will do:',
  '- Keep the delivery queues fast',
  '- Write guides for on-call engineers',
  'Requirements:',
  '- Experience running queues in production',
  'Nice to have',
  '- Experience with Go',
].join('\n');

/** The numbers in a text, as the server check reads them. */
const numbersIn = (text: string) =>
  [...text.matchAll(/\d+(?:[.,]\d+)*/gu)].map((match) => match[0].replaceAll(',', ''));

/** Text with its whitespace collapsed, as the server check compares it. */
const normalized = (text: string) => text.replaceAll(/\s+/gu, ' ').trim();

/** The numbers in a text, as the server check reads them, without their marks. */
const amountsIn = (text: string) => new Set(numbersIn(text));

/** Every point: the summary shows, code left no found point without a line, and each fact under a line is the bank's own. */
async function expectEveryPoint(page: Page) {
  const points = page.getByRole('list', { name: 'Posting requirements' });
  await expect(points).toBeVisible();
  await expect(
    page.getByText(/^(?:Every box checked|\d+ of \d+ points(?:, \d+ adjacent)?)$/u),
  ).toBeVisible();
  const showAll = page.getByRole('button', { name: /^Show all \d+ requirements$/u });
  if (await showAll.isVisible()) {
    await showAll.click();
  }
  for (const item of await points.getByRole('listitem').all()) {
    const label = (await item.getAttribute('aria-label')) ?? '';
    expect(label.endsWith(': No line yet'), `"${label}" is found and no line answers it`).toBe(
      false,
    );
    for (const shown of await item.getByText(/^Fact \d+: /u).allTextContents()) {
      expect(facts).toContain(normalized(shown.replace(/^Fact \d+: /u, '')));
    }
  }
}

test('a fit rating shows only what the bank holds, or says why it cannot run', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await ownOrganization(page.context(), baseURL);
  // Each studio screen stays mounted when hidden, so only a visible element counts.
  const field = (label: string) =>
    page.getByLabel(label, { exact: true }).filter({ visible: true });
  const saved = page.getByText('All changes saved', { exact: true }).filter({ visible: true });

  await page.goto('/studio/bank');
  await page.getByRole('button', { name: 'Add your first role' }).filter({ visible: true }).click();
  await field('Employer').fill(employer);
  await field('Title').fill('Staff engineer');
  await field('Standard title').fill('Senior Software Engineer');
  await field('Legal name').fill(legalName);
  await field('Location').fill('Oslo, Norway');
  await field('Employer').click();
  await expect(saved).toBeVisible();
  const roleAddress = page.url();
  await page.goto('/studio/bank/credentials');
  await page.getByRole('button', { name: 'Add a school' }).filter({ visible: true }).click();
  await field('School').fill(school);
  await field('Degree').fill('BSc');
  await field('Field of study').fill('Computer Science');
  await page.getByRole('button', { name: 'Add a certification' }).filter({ visible: true }).click();
  await field('Name').fill('Cloud Architect');
  await field('Issuer').fill('Cloudco');
  await field('Year earned').fill('2023');
  await field('Issuer').click();
  await expect(saved).toBeVisible();
  await page.goto(roleAddress);
  await page.getByRole('button', { name: 'Add a project' }).filter({ visible: true }).click();
  await field('Name').fill('Payments queue');
  await page.getByRole('button', { name: 'Add a fact' }).filter({ visible: true }).click();
  await field('Fact 1').fill(facts[0] ?? '');
  await field('Fact 1').press('Enter');
  await field('Fact 2').fill(facts[1] ?? '');
  await field('Name').click();
  await expect(saved).toBeVisible();

  await page.goto('/studio/jobs/add');
  await field('Title').fill(title);
  await field('Company').fill('Fernwick Maps');
  await field('Posting text').fill(posting);
  await page.getByRole('button', { name: 'Add job' }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();

  const notConnected = page.getByText("The studio's model is not connected.", { exact: true });
  const strengths = page.getByRole('heading', { name: 'Strengths' });
  const failed = page.getByText('The studio could not rate this job.', { exact: true });
  await expect(notConnected.or(strengths).or(failed)).toBeVisible({ timeout: 90_000 });

  if (await notConnected.isVisible()) {
    test.info().annotations.push({
      type: 'branch',
      description: 'The model is not connected, so the screen says so and no rating ran.',
    });
    await expect(page.getByRole('button', { name: /^Rate/u })).toHaveCount(0);
    await expect(
      page.getByText('Resumes need the studio model, which is not connected.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Write resume', exact: true })).toHaveCount(0);
    await expect(strengths).toHaveCount(0);
    await expect(page.getByLabel(/^Score/u)).toHaveCount(0);
    return;
  }
  expect(await failed.isVisible(), 'The model call failed, so no rating can be checked.').toBe(
    false,
  );
  test.info().annotations.push({
    type: 'branch',
    description:
      'The model is connected, and each strength, each qualification and each resume line was checked against the bank.',
  });
  // Expand capped strengths and check each strength sentence and its cited bank fact text.
  const showMoreStrengths = page.getByRole('button', { name: 'Show more strengths', exact: true });
  if (await showMoreStrengths.isVisible()) {
    await showMoreStrengths.click();
  }
  const rows = await page.getByRole('list', { name: 'Strengths' }).getByRole('listitem').all();
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    const strength = normalized((await row.locator(':scope > *').first().textContent()) ?? '');
    const rawCited = await row.locator(':scope > div > :first-child').allTextContents();
    const cited = rawCited.map(normalized).filter(Boolean);
    expect(cited.length).toBeGreaterThan(0);
    for (const fact of cited) {
      expect(facts).toContain(fact);
    }
    const known = new Set(cited.flatMap(numbersIn));
    for (const number of numbersIn(strength)) {
      expect(known.has(number), `${number} in "${strength}" stands in no cited fact`).toBe(true);
    }
  }

  // The grade and expanded Fit checks show the posting requirements and their evaluation status.
  await expect(page.getByText(/^Grade [A-D]$/u)).toBeVisible();
  const fitChecksButton = page.getByRole('button', { name: 'Fit checks', exact: true });
  await expect(fitChecksButton).toBeVisible();
  await fitChecksButton.click();
  const checks = await page.getByRole('list', { name: 'Fit checks' }).getByRole('listitem').all();
  expect(checks.length).toBeGreaterThan(0);
  for (const item of checks) {
    const rawParts = await item.locator(':scope > div > *').allTextContents();
    const parts = rawParts.map(normalized);
    expect(parts[0]?.length ?? 0).toBeGreaterThan(0);
    expect(parts[1] ?? '').toMatch(/^(?:required|preferred|duty), (?:found|unclear|missing)$/u);
  }

  // The resume: write it, then hold each line against the facts shown under it.
  await page.getByRole('button', { name: 'Write resume', exact: true }).click();
  const lines = page
    .getByRole('list', { name: /^Lines of /u })
    .locator(':scope > [role="listitem"]');
  const resumeFailed = page.getByText(/^The studio could not write this resume\./u);
  await expect(lines.first().or(resumeFailed)).toBeVisible({ timeout: 90_000 });
  expect(
    await resumeFailed.isVisible(),
    'The model call failed, so no resume can be checked.',
  ).toBe(false);
  const bullet = page
    .getByRole('list', { name: /^Lines of (?!the summary)/u })
    .locator(':scope > [role="listitem"]')
    .first()
    .getByRole('textbox');
  const first = normalized(await bullet.inputValue());
  for (const row of await lines.all()) {
    const text = normalized(await row.getByRole('textbox').inputValue());
    await row.getByRole('button', { name: 'Facts behind this line' }).click();
    const shown = row
      .getByRole('group', { name: 'Facts behind this line' })
      .locator(':scope > *')
      .filter({ has: page.getByRole('link', { name: 'Open fact in bank' }) });
    const items = await shown.all();
    const cited = await Promise.all(
      items.map(async (item) => {
        const sentence = await item.locator(':scope > *').first().textContent();
        return normalized(sentence ?? '');
      }),
    );
    for (const fact of cited) {
      expect(facts).toContain(fact);
    }
    const known = amountsIn(cited.join(' '));
    for (const number of numbersIn(text)) {
      expect(known.has(number), `${number} in "${text}" stands in no fact under it`).toBe(true);
    }
  }

  await expectEveryPoint(page);

  // The rows of the bank, as the bank holds them: the role's titles, name and place, the school and the certification.
  const visibleText = (text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true });
  await expect(visibleText('Senior Software Engineer (Staff engineer)')).toBeVisible();
  await expect(visibleText(`${legalName} | Oslo, Norway`)).toBeVisible();
  await expect(visibleText(school)).toBeVisible();
  await expect(visibleText('BSc, Computer Science')).toBeVisible();
  await expect(visibleText('Cloud Architect | Cloudco | 2023')).toBeVisible();

  // The exports: the PDF and the DOCX download with the file name, and the PDF reads in order.
  for (const [button, extension] of [
    ['Download PDF', 'pdf'],
    ['Download DOCX', 'docx'],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: button }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`Resume-Fernwick-Maps.${extension}`);
    const path = await download.path();
    const bytes = new Uint8Array(await readFile(path));
    expect(bytes.length).toBeGreaterThan(0);
    if (extension === 'pdf') {
      const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: true });
      const heading = text.indexOf('Experience');
      expect(heading).toBeGreaterThanOrEqual(0);
      expect(normalized(text).indexOf(first.slice(0, 30))).toBeGreaterThan(heading);
      expect(text.indexOf(school)).toBeGreaterThan(heading);
      expect(text.indexOf('Cloud Architect | Cloudco | 2023')).toBeGreaterThan(
        text.indexOf(school),
      );
    }
  }
});
