import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from '@playwright/test';
import type { Browser } from '@playwright/test';

const clientDir = path.resolve(import.meta.dirname, '../dist/client');
const cssFiles = readdirSync(path.join(clientDir, 'assets')).filter((name) =>
  name.endsWith('.css'),
);
const compiledCss = cssFiles
  .map((name) => readFileSync(path.join(clientDir, 'assets', name), 'utf-8'))
  .join('\n');
const interFont = readFileSync(path.join(clientDir, 'fonts/InterVariable.woff2'));
const geistMonoFont = readFileSync(path.join(clientDir, 'fonts/GeistMonoVariable.woff2'));
const slopSansFont = readFileSync(path.join(clientDir, 'fonts/SlopSans.woff2'));

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

test('local WOFF2 Inter and Geist Mono fonts load cleanly with zero failed requests', async () => {
  const context = await browser.newContext();
  const failed: string[] = [];
  await context.route('https://app.test/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') {
      await route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body class="bg-bg text-fg">
    <main>
      <h1 class="font-sans text-heading">Inter headline</h1>
      <code class="font-mono text-label">Geist Mono snippet</code>
    </main>
  </body>
</html>`,
      });
      return;
    }
    if (url.pathname === '/assets/app.css') {
      await route.fulfill({ contentType: 'text/css; charset=utf-8', body: compiledCss });
      return;
    }
    if (url.pathname === '/fonts/InterVariable.woff2') {
      await route.fulfill({ contentType: 'font/woff2', body: interFont });
      return;
    }
    if (url.pathname === '/fonts/GeistMonoVariable.woff2') {
      await route.fulfill({ contentType: 'font/woff2', body: geistMonoFont });
      return;
    }
    failed.push(url.pathname);
    await route.fulfill({ status: 404, body: 'Not found' });
  });

  const page = await context.newPage();
  await page.goto('https://app.test/', { waitUntil: 'networkidle' });
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter((font) => font.status === 'loaded')
      .map((font) => font.family.replaceAll(/["']/gu, ''));
  });

  expect(failed).toEqual([]);
  expect(loaded).toContain('Inter');
  expect(loaded).toContain('Geist Mono');
  expect(loaded).not.toContain('Slop Sans');
  await context.close();
});

test('Slop Sans loads on demand for outward copy surfaces when data-slop-sans is on', async () => {
  const context = await browser.newContext();
  const requested: string[] = [];
  await context.route('https://app.test/**', async (route) => {
    const url = new URL(route.request().url());
    requested.push(url.pathname);
    if (url.pathname === '/') {
      await route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html>
<html lang="en" class="dark" data-slop-sans="on">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body class="bg-bg text-fg">
    <main>
      <h1 id="chrome" class="font-sans text-heading">Studio chrome</h1>
      <div data-outward-copy="true">
        <p id="copy" class="font-sans text-body">Let that sink in. We delve into a testament to innovation.</p>
        <textarea id="draft">Let that sink in.</textarea>
      </div>
    </main>
  </body>
</html>`,
      });
      return;
    }
    if (url.pathname === '/assets/app.css') {
      await route.fulfill({ contentType: 'text/css; charset=utf-8', body: compiledCss });
      return;
    }
    if (url.pathname === '/fonts/InterVariable.woff2') {
      await route.fulfill({ contentType: 'font/woff2', body: interFont });
      return;
    }
    if (url.pathname === '/fonts/SlopSans.woff2') {
      await route.fulfill({ contentType: 'font/woff2', body: slopSansFont });
      return;
    }
    await route.fulfill({ status: 404, body: 'Not found' });
  });

  const page = await context.newPage();
  await page.goto('https://app.test/', { waitUntil: 'networkidle' });
  const result = await page.evaluate(async () => {
    await document.fonts.ready;
    const loaded = [...document.fonts]
      .filter((font) => font.status === 'loaded')
      .map((font) => font.family.replaceAll(/["']/gu, ''));
    const chromeEl = document.querySelector('#chrome');
    const copyEl = document.querySelector('#copy');
    const draftEl = document.querySelector('#draft');
    if (!chromeEl || !copyEl || !draftEl) {
      throw new Error('Expected test elements to render.');
    }
    const chromeStyle = getComputedStyle(chromeEl);
    const copyStyle = getComputedStyle(copyEl);
    const draftStyle = getComputedStyle(draftEl);
    return {
      loaded,
      chromeFont: chromeStyle.fontFamily,
      copyFont: copyStyle.fontFamily,
      copyFeatures: copyStyle.fontFeatureSettings,
      draftFont: draftStyle.fontFamily,
      draftFeatures: draftStyle.fontFeatureSettings,
    };
  });

  expect(requested).toContain('/fonts/SlopSans.woff2');
  expect(result.loaded).toContain('Slop Sans');
  expect(result.chromeFont).not.toContain('Slop Sans');
  expect(result.copyFont).toContain('Slop Sans');
  expect(result.copyFeatures).toContain('calt');
  expect(result.draftFont).toContain('Slop Sans');
  expect(result.draftFeatures).toContain('calt');
  await context.close();
});
