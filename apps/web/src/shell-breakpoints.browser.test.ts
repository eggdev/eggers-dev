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

const shellHtml = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <style>${compiledCss}</style>
  </head>
  <body class="bg-bg text-fg">
    <div class="workspace">
      <aside class="workspace-rail">
        <a class="workspace-brand" href="/"><span class="workspace-mark"><span></span><span></span><span></span></span><span class="truncate">Eggers.dev</span></a>
        <nav class="workspace-nav" aria-label="Workspace">
          <a class="workspace-destination" href="/studio" aria-current="page"><span>Home</span></a>
          <a class="workspace-destination" href="/studio/jobs"><span>Jobs</span></a>
          <a class="workspace-destination" href="/studio/companies"><span>Companies</span></a>
          <a class="workspace-destination" href="/studio/bank"><span>Bank</span></a>
          <a class="workspace-destination" href="/studio/profile"><span>Profile</span></a>
        </nav>
        <div class="workspace-footer">
          <a class="workspace-destination" href="/">View public page</a>
        </div>
      </aside>
      <div class="workspace-body">
        <main class="workspace-collection">
          <header class="workspace-header"><h1>Studio</h1></header>
          <p class="font-sans text-body text-fg-muted">Desktop left rail and mobile bottom dock shell check.</p>
        </main>
      </div>
    </div>
  </body>
</html>`;

let browser: Browser;

beforeAll(async () => {
  expect(cssFiles.length).toBeGreaterThan(0);
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

test('desktop 1440x900 renders a left navigation rail with no horizontal overflow', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.setContent(shellHtml, { waitUntil: 'load' });

  const metrics = await page.evaluate(() => {
    const rail = document.querySelector('.workspace-rail');
    const body = document.querySelector('.workspace-body');
    const footer = document.querySelector('.workspace-footer');
    const railRect = rail?.getBoundingClientRect();
    return {
      railX: railRect?.x ?? -1,
      railWidth: railRect?.width ?? 0,
      railHeight: railRect?.height ?? 0,
      bodyMarginLeft: body ? Number(getComputedStyle(body).marginLeft.replace(/px$/u, '')) : -1,
      footerDisplay: footer ? getComputedStyle(footer).display : 'none',
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

  expect(metrics.railX).toBe(0);
  expect(metrics.railWidth).toBeGreaterThanOrEqual(180);
  expect(metrics.railHeight).toBeGreaterThanOrEqual(800);
  expect(metrics.bodyMarginLeft).toBeGreaterThanOrEqual(180);
  expect(metrics.footerDisplay).not.toBe('none');
  expect(metrics.overflowX).toBeLessThanOrEqual(0);
  await context.close();
});

test('mobile 390x844 renders a bottom navigation dock with no horizontal overflow', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.setContent(shellHtml, { waitUntil: 'load' });

  const metrics = await page.evaluate(() => {
    const rail = document.querySelector('.workspace-rail');
    const body = document.querySelector('.workspace-body');
    const footer = document.querySelector('.workspace-footer');
    const railRect = rail?.getBoundingClientRect();
    return {
      railBottom: railRect ? railRect.y + railRect.height : 0,
      railWidth: railRect?.width ?? 0,
      railHeight: railRect?.height ?? 999,
      bodyMarginLeft: body ? Number(getComputedStyle(body).marginLeft.replace(/px$/u, '')) : -1,
      footerDisplay: footer ? getComputedStyle(footer).display : 'block',
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

  expect(metrics.railBottom).toBeGreaterThanOrEqual(840);
  expect(metrics.railWidth).toBeGreaterThanOrEqual(380);
  expect(metrics.railHeight).toBeLessThanOrEqual(140);
  expect(metrics.bodyMarginLeft).toBe(0);
  expect(metrics.footerDisplay).toBe('none');
  expect(metrics.overflowX).toBeLessThanOrEqual(0);
  await context.close();
});
