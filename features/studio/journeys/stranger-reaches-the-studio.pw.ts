/**
 * stranger-reaches-the-studio: A stranger with no Cloudflare Access identity opens the studio, a deep studio path and the sync socket on the live site, and each one is refused, while the public page opens with no sign-in.
 * State: retained
 * Contract: docs/contributing/architecture/stranger-reaches-the-studio.md
 * Actor and platform: a stranger with no session and no Access cookie, web
 * Entry: `/studio`, `/studio/bank`, `/studio/chat` and the sync socket of the deployed site
 * Prerequisites: a deployed site behind Cloudflare Access. Run by its ID, it runs against the `deploy.url` of clutch.yaml, and the Deploy workflow runs it after each deploy.
 * Isolation and cleanup: it only reads, and holds no identity, so nothing can change. It writes nothing.
 * Production: only
 * Budget: 30 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Request `/` with no cookie | 200, with no redirect to a sign-in | status assertion |
 * | Request `/studio` and `/studio/bank` with no cookie | Cloudflare Access answers 302 to its own sign-in at `*.cloudflareaccess.com`, so no studio file reaches the stranger | status and location assertions |
 * | Ask to open the sync socket at the page origin, and at the API's own address | Access answers each upgrade with 302, 401 or 403, never 101 | status assertions |
 * | Post a message to the Home chat at `/studio/chat` | Access answers 302, 401 or 403 | status assertion |
 *
 * Failure condition: a studio path answers anything but the Access redirect, or an upgrade of the sync socket answers 101, for a request with no Access identity.
 * Driver: `mise exec -- bun run journey stranger-reaches-the-studio`
 * Evidence: the Playwright list output, and a trace in `test-results/journeys/` on failure
 * Limits: only a deployed site has Access, so the dev servers cannot run it. The server's own check, which refuses a socket with no valid Access token even when a request goes around Access, is proven on the whole API by `apps/api/src/access.test.ts`, with a stand-in Access team, in each run.
 */
import { expect } from '@playwright/test';
import { test } from '@repo/journeys/testing/test';

/**
 * The API's own address, which the server render of `/` reads: the `api.`
 * subdomain of the site, as `apps/api/wrangler.jsonc` names it. Access
 * guards it too.
 */
const apiOriginOf = (site: string) => {
  const url = new URL(site);
  url.hostname = `api.${url.hostname}`;
  return url.origin;
};

/** The answers of Access to a request with no identity: its sign-in, or a refusal. */
const refusals = [302, 401, 403];

/** The headers of a browser that opens a WebSocket. */
const upgrade = {
  connection: 'Upgrade',
  upgrade: 'websocket',
  'sec-websocket-version': '13',
  // Any 16 bytes in base64. These spell a word, so no scanner reads them as a key.
  'sec-websocket-key': btoa('stranger at door'),
};

test('a stranger is refused at the studio and the sync socket, and the public page stays open', async ({
  baseURL,
  playwright,
}) => {
  const stranger = await playwright.request.newContext({ baseURL });
  const home = await stranger.get('/', { maxRedirects: 0 });
  expect(home.status()).toBe(200);
  for (const path of ['/studio', '/studio/bank']) {
    const response = await stranger.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(302);
    expect(new URL(response.headers().location ?? '', baseURL).host, path).toMatch(
      /\.cloudflareaccess\.com$/u,
    );
  }
  // An upgrade that the server accepted would answer 101. Access answers first.
  const site = baseURL ?? '';
  for (const url of [new URL('/sync', site).href, `${apiOriginOf(site)}/sync`]) {
    const response = await stranger.get(url, { headers: upgrade, maxRedirects: 0 });
    expect(refusals, url).toContain(response.status());
  }
  // The Home chat goes to the API Worker, under the studio's Access destination.
  const chat = await stranger.post('/studio/chat', { data: { message: 'hi' }, maxRedirects: 0 });
  expect(refusals, '/studio/chat').toContain(chat.status());
  await stranger.dispose();
});
