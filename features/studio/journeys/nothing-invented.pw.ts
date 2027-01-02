/**
 * nothing-invented: The owner keeps an invented bank and adds a job, and CI proves BOTH clean refusal when the studio model is unavailable AND grounded, citation-backed fit rating, resume generation, and PDF/DOCX export with zero invented claims when an OpenAI-compatible model endpoint answers.
 * State: retained
 * Contract: Job, Fit, jobs/add-job, jobs/rate-job
 * Actor and platform: the dev actor in the studio, web
 * Entry: a cold deep link to `/studio/bank`, then `/studio/jobs/add`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`. Test 1 exercises the default `MODEL_PROVIDER=off` space; Test 2 isolates a dedicated dev Durable Object space backed by a deterministic local OpenAI-compatible upstream.
 * Isolation and cleanup: each test gets an organization of its own through the development identity, and the connected-model test isolates its Space Durable Object via `dev-space-id`. Delete `.data/` to drop them all.
 * Budget: 120 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Add a role, credentials, a project, two facts, and a job while the model is disconnected | The job screen says "The studio's model is not connected.", offers no Rate or Write resume button, and shows no score or strengths | text and absence assertions |
 * | Add the same bank and job against an OpenAI-compatible model endpoint (which also returns an adversarial invented 99% / 50-service claim) | The adversarial invented strength is stripped; every rendered strength cites only the bank's own facts word for word, and every number stands in its cited facts | text and numeric grounding assertions |
 * | Read the grade and expanded Fit checks | The grade shows and each check displays its kind and evaluation status | text assertions |
 * | Write the resume and inspect every point and line | Each fact under a resume line is one of the two facts of the bank, word for word, each number stands in a cited fact, and no found point is left without a line | text and numeric grounding assertions |
 * | Download the PDF and the DOCX | Each file is named `Resume-Fernwick-Maps`, and the PDF's extracted text holds the Experience heading before the first resume line, then the school and the certification | download and PDF text assertions |
 *
 * Failure condition: a strength, qualification, or resume line shows an invented number or claim absent from the bank, a disconnected model offers a rating that cannot run, or the OpenAI-compatible model path fails to run or export.
 * Driver: `mise exec -- bun run journey nothing-invented`
 * Evidence: Playwright list output across both tests, upstream call counts, and traces in `test-results/journeys/` on failure
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';

import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startGroundedOpenAiMock } from '@repo/journeys/testing/grounded-openai-mock';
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

const numbersIn = (text: string) =>
  [...text.matchAll(/\d+(?:[.,]\d+)*/gu)].map((match) => match[0].replaceAll(',', ''));

const normalized = (text: string) => text.replaceAll(/\s+/gu, ' ').trim();

const amountsIn = (text: string) => new Set(numbersIn(text));

function resolveDevApiUrl(): string {
  const fromEnv = process.env['JOURNEY_API_URL']?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  const portlessBin = path.resolve(process.cwd(), 'node_modules/.bin/portless');
  return execFileSync(portlessBin, ['get', 'api.eggers-dev'], {
    cwd: process.cwd(),
    encoding: 'utf-8',
    env: { PORTLESS_PORT: '1355', PORTLESS_HTTPS: '1', ...process.env },
  }).trim();
}

function configureDevSpaceModel(
  apiUrl: string,
  spaceId: string,
  mockBaseUrl: string,
): Promise<void> {
  const target = new URL('/dev/model', apiUrl);
  const body = JSON.stringify({ baseUrl: mockBaseUrl, model: 'muse-glimmer-1.5-30b' });
  const isHttps = target.protocol === 'https:';
  return new Promise((resolve, reject) => {
    const req = (isHttps ? https : http).request(
      target,
      {
        method: 'POST',
        rejectUnauthorized: !target.hostname.endsWith('.localhost'),
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          cookie: `dev-space-id=${spaceId}`,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf-8');
          if (res.statusCode === 200) {
            resolve();
          } else {
            reject(new Error(`POST /dev/model returned ${res.statusCode}: ${text}`));
          }
        });
      },
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function seedBankAndAddJob(page: Page) {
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
  await page.reload();
  await expect(field('Fact 1')).toHaveValue(facts[0] ?? '');
  await expect(field('Fact 2')).toHaveValue(facts[1] ?? '');

  await page.goto('/studio/jobs/add');
  await field('Title').fill(title);
  await field('Company').fill('Fernwick Maps');
  await field('Posting text').fill(posting);
  await page.getByRole('button', { name: 'Add job' }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
}

async function expectEveryPoint(page: Page) {
  const points = page.getByRole('list', { name: 'Posting requirements' });
  await expect(points).toBeVisible();
  await expect(
    page.getByText(/^(?:Every box checked|\d+ of \d+ points(?:, \d+ adjacent)?)$/u),
  ).toBeVisible();
  const showAll = page.getByRole('button', { name: /^Show all \d+ requirements$/u });
  const expandedAll = await showAll.isVisible();
  if (expandedAll) {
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
  if (expandedAll) {
    await page.getByRole('button', { name: 'Show fewer requirements', exact: true }).click();
  }
}

test('when the studio model is not connected, a job refuses rating and resume writing cleanly', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await ownOrganization(page.context(), baseURL);
  await seedBankAndAddJob(page);

  const notConnected = page.getByText("The studio's model is not connected.", { exact: true });
  const strengths = page.getByRole('heading', { name: 'Strengths' });
  await expect(notConnected).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^Rate/u })).toHaveCount(0);
  await expect(
    page.getByText('Resumes need the studio model, which is not connected.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write resume', exact: true })).toHaveCount(0);
  await expect(strengths).toHaveCount(0);
  await expect(page.getByLabel(/^Score/u)).toHaveCount(0);
});

test('when an OpenAI-compatible model answers, fit ratings, resume lines, and exports stay strictly grounded in the bank', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  if (!baseURL) {
    throw new Error('nothing-invented requires baseURL.');
  }
  const mock = await startGroundedOpenAiMock();
  const spaceId = `grounded-${randomUUID()}`;
  const apiUrl = resolveDevApiUrl();
  try {
    await configureDevSpaceModel(apiUrl, spaceId, mock.baseUrl);
    await ownOrganization(page.context(), baseURL);
    await page.context().addCookies([{ name: 'dev-space-id', value: spaceId, url: baseURL }]);

    await seedBankAndAddJob(page);

    const strengths = page.getByRole('heading', { name: 'Strengths' });
    const failed = page.getByText('The studio could not rate this job.', { exact: true });
    await expect(strengths.or(failed)).toBeVisible({ timeout: 90_000 });
    expect(await failed.isVisible(), 'The model call failed, so no rating can be checked.').toBe(
      false,
    );
    expect(mock.counts.fitCalls).toBeGreaterThanOrEqual(1);

    const showMoreStrengths = page.getByRole('button', {
      name: 'Show more strengths',
      exact: true,
    });
    if (await showMoreStrengths.isVisible()) {
      await showMoreStrengths.click();
    }
    const strengthItems = page.getByRole('list', { name: 'Strengths' }).getByRole('listitem');
    await expect(strengthItems).toHaveCount(2);
    const rows = await strengthItems.all();
    for (const row of rows) {
      const strength = normalized((await row.locator(':scope > *').first().textContent()) ?? '');
      // Adversarial invented 99% / 50 microservices strength from upstream must never appear.
      expect(strength).not.toContain('99');
      expect(strength).not.toContain('50');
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

    await expect(page.getByText(/^Grade [A-D]$/u)).toBeVisible();
    const fitChecksButton = page.getByRole('button', { name: 'Fit checks', exact: true });
    await expect(fitChecksButton).toBeVisible();
    await fitChecksButton.click();
    const checkItems = page.getByRole('list', { name: 'Fit checks' }).getByRole('listitem');
    await expect(checkItems.first()).toBeVisible();
    const checks = await checkItems.all();
    expect(checks.length).toBeGreaterThan(0);
    for (const item of checks) {
      const rawParts = await item.locator(':scope > div > *').allTextContents();
      const parts = rawParts.map(normalized);
      expect(parts[0]?.length ?? 0).toBeGreaterThan(0);
      expect(parts[1] ?? '').toMatch(
        /^(?:required|preferred|duty|skill), (?:found|unclear|missing)$/u,
      );
    }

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
    expect(mock.counts.slotCalls).toBeGreaterThanOrEqual(1);

    const bullet = page
      .getByRole('list', { name: /^Lines of (?!the summary)/u })
      .locator(':scope > [role="listitem"]')
      .first();
    await expect(bullet.getByRole('textbox')).toHaveCount(0);
    await bullet.getByRole('button', { name: 'Edit bullet' }).click();
    const first = normalized(await bullet.getByRole('textbox').inputValue());
    await expect(bullet.getByRole('textbox')).toBeFocused();
    await page.screenshot({ path: test.info().outputPath('resume-editor.png') });
    const tentative = `${first} 999%`;
    await bullet.getByRole('textbox').fill(tentative);
    await expect(bullet.getByRole('button', { name: 'Save bullet' })).toBeDisabled();
    await bullet.getByRole('link', { name: 'Open fact in bank' }).first().click();
    await expect(page).toHaveURL(/#fact-/u);
    await expect(page.locator('[id^="fact-"]:focus')).toBeVisible();
    await page.goBack();
    await expect(bullet.getByRole('textbox')).toHaveValue(tentative);
    await expect(bullet.getByRole('textbox')).toBeFocused();
    await bullet.getByRole('button', { name: 'Close editor' }).click();
    await bullet.getByRole('button', { name: 'Discard draft' }).click();
    for (const row of await lines.all()) {
      await row.getByRole('button', { name: /^Edit (bullet|summary)$/u }).click();
      const text = normalized(await row.getByRole('textbox').inputValue());
      await row.getByRole('button', { name: 'Close editor' }).click();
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

    const visibleText = (text: string) =>
      page.getByText(text, { exact: true }).filter({ visible: true });
    await expect(visibleText('Senior Software Engineer (Staff engineer)')).toBeVisible();
    await expect(visibleText(`${legalName} | Oslo, Norway`)).toBeVisible();
    await expect(visibleText(school)).toBeVisible();
    await expect(visibleText('BSc, Computer Science')).toBeVisible();
    await expect(visibleText('Cloud Architect | Cloudco | 2023')).toBeVisible();

    for (const [button, extension] of [
      ['Download PDF', 'pdf'],
      ['Download DOCX', 'docx'],
    ] as const) {
      if (extension === 'docx') {
        await page.getByRole('button', { name: 'Exports & versions' }).click();
      }
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: button }).click(),
      ]);
      expect(download.suggestedFilename()).toBe(`Resume-Fernwick-Maps.${extension}`);
      const downloadPath = await download.path();
      if (!downloadPath) {
        throw new Error(`Expected downloaded file path for ${extension}.`);
      }
      const bytes = new Uint8Array(await readFile(downloadPath));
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
  } finally {
    await configureDevSpaceModel(apiUrl, spaceId, '').catch(() => null);
    await mock.stop();
  }
});
