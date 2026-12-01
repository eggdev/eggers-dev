/**
 * public-reads-pass-access: A visitor's page reads the public routes of the API at its own address, and Cloudflare Access lets each read through with no sign-in.
 * State: retained
 * Contract: docs/contributing/setup/deploy.md
 * Actor and platform: a visitor with no session and no Access cookie, web
 * Entry: the public read routes of `api.<site>`, which the server of `/` calls
 * Prerequisites: a deployed site behind Cloudflare Access. Run by its ID, it runs against the `deploy.url` of clutch.yaml, and the Deploy workflow runs it after each deploy.
 * Isolation and cleanup: it only reads. It never posts a question, so it costs no model call. It writes nothing.
 * Production: only
 * Budget: 30 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Read the chat status, the profile and the bank of `api.<site>` with no cookie | Each answers 200 with JSON, not a redirect of Access | status and body assertions |
 *
 * Failure condition: Access answers a public read with its sign-in or a refusal, so the server of `/` cannot read it.
 * Driver: `mise exec -- bun run journey public-reads-pass-access`
 * Evidence: the Playwright list output, and a trace in `test-results/journeys/` on failure
 * Limits: only a deployed site has Access. It does not post to `/public/chat`, which the Bypass application also covers, because each question calls the model.
 */
import { expect } from '@playwright/test';
import { test } from '@repo/journeys/testing/test';

/** The API's own address: the `api.` subdomain of the site, as `apps/api/wrangler.jsonc` names it. */
const apiOriginOf = (site: string) => {
  const url = new URL(site);
  url.hostname = `api.${url.hostname}`;
  return url.origin;
};

test('the public reads of the API pass Access with no sign-in', async ({ baseURL, playwright }) => {
  const visitor = await playwright.request.newContext();
  const api = apiOriginOf(baseURL ?? '');
  const reads: Array<[string, string]> = [
    ['/public/chat/status', 'connected'],
    ['/public/profile', 'profile'],
    ['/public/bank', 'bank'],
  ];
  for (const [path, key] of reads) {
    const response = await visitor.get(`${api}${path}`, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(Object.keys(await response.json()), path).toContain(key);
  }
  await visitor.dispose();
});
