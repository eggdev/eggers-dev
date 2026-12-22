/**
 * public-page-live: A visitor with no session opens the public page, and the server sends it whole, with its compiled stylesheet, from a server that read the profile from the API.
 * State: retained
 * Contract: Profile
 * Actor and platform: a visitor with no session and no cookie, web
 * Entry: the `/` route
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`, or a deployed site, from `mise exec -- bun run journey --production <url>`
 * Isolation and cleanup: it only reads, and sets no cookie, so it runs on production too. It writes nothing.
 * Production: yes
 * Budget: 30 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Request `/` with no cookie | 200 with SSR HTML holding a `<link rel="stylesheet"` and `<main` landmark, so the render was buffered and the API answered | status and body assertions |
 * | Open `/` in the browser | The page stays on its own address, asks for no sign-in, and shows its first heading | URL and heading assertions |
 *
 * Failure condition: `/` answers anything but 200, the 503 page of an API that did not answer included, or its HTML lacks its stylesheet or main landmark, or the page sends the visitor to a sign-in.
 * Driver: `mise exec -- bun run journey public-page-live`. The Deploy workflow runs it on production after each deploy.
 * Evidence: the Playwright list output, and a trace in `test-results/journeys/` on failure
 * Limits: it reads whatever profile the target holds, so it asserts no profile text. `public-page-open` and `one-copy` prove what the page shows.
 */
import { expect } from '@playwright/test';
import { test } from '@repo/journeys/testing/test';

test('a visitor opens the public page with no sign-in, styled from the first byte', async ({
  page,
  baseURL,
  playwright,
}) => {
  const visitor = await playwright.request.newContext(baseURL ? { baseURL } : {});
  const response = await visitor.get('/', { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
  const html = await response.text();
  expect(html).toContain('rel="stylesheet"');
  expect(html).toContain('<main');
  await visitor.dispose();

  await page.goto('/');
  expect(new URL(page.url()).host).toBe(new URL(baseURL ?? page.url()).host);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
