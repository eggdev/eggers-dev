/**
 * public-reads-pass-access: A visitor's page reads the public chat status at the site, and Cloudflare Access lets the read through with no sign-in.
 * State: retained
 * Contract: docs/contributing/setup/deploy.md
 * Actor and platform: a visitor with no session and no Access cookie, web
 * Entry: `GET /public/chat` of the site, which the web Worker answers through its service binding to the API
 * Prerequisites: a deployed site behind Cloudflare Access. Run by its ID, it runs against the `deploy.url` of clutch.yaml.
 * Isolation and cleanup: it only reads. It never posts a question, so it costs no model call. It writes nothing.
 * Production: only
 * Budget: 30 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Read the chat status of the site with no cookie | It answers 200 with JSON, not a redirect of Access | status and body assertions |
 *
 * Failure condition: Access answers the public read with its sign-in or a refusal, so the page cannot tell whether the chat is open.
 * Driver: `mise exec -- bun run journey public-reads-pass-access`
 * Evidence: the Playwright list output, and a trace in `test-results/journeys/` on failure
 * Limits: only a deployed site has Access. It does not post a question, because each question calls the model.
 */
import { expect } from '@playwright/test';
import { test } from '@repo/journeys/testing/test';

test('the public chat status passes Access with no sign-in', async ({
  baseURL,
  page,
  playwright,
}) => {
  const visitor = await playwright.request.newContext({ baseURL });
  const status = await visitor.get('/public/chat', { maxRedirects: 0 });
  expect(status.status()).toBe(200);
  expect(status.headers()['content-type'] ?? '').toContain('application/json');
  await status.json();
  await visitor.dispose();
  // The harness checks the last page shown, so the journey ends on the page that makes this read.
  await page.goto('/');
});
