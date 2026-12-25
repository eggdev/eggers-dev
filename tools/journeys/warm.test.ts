import { expect, test } from 'bun:test';

import * as Warm from '@tools/journeys/warm';
import type { WarmBrowser } from '@tools/journeys/warm';

/** A browser that records what the warm-up visits, and closes on demand. */
function fakeBrowser(failOn?: string): {
  launch: () => Promise<WarmBrowser>;
  visited: string[];
  cookies: () => unknown;
  closed: () => boolean;
} {
  const visited: string[] = [];
  let cookies: unknown;
  let closed = false;
  const locator: Warm.WarmLocator = {
    first: () => locator,
    waitFor: () =>
      failOn !== undefined && visited.at(-1)?.includes(failOn)
        ? Promise.reject(new Error('Timeout 120000ms exceeded'))
        : Promise.resolve(),
  };
  const browser: WarmBrowser = {
    newContext: () =>
      Promise.resolve({
        addCookies: (list) => {
          cookies = list;
          return Promise.resolve();
        },
        newPage: () =>
          Promise.resolve({
            goto: (href: string) => {
              visited.push(href);
              return failOn !== undefined && href.includes(failOn)
                ? Promise.reject(new Error('net::ERR_CONNECTION_REFUSED'))
                : Promise.resolve(null);
            },
            getByRole: () => locator,
          }),
      }),
    close: () => {
      closed = true;
      return Promise.resolve();
    },
  };
  return {
    launch: () => Promise.resolve(browser),
    visited,
    cookies: () => cookies,
    closed: () => closed,
  };
}

test('warmWeb visits each warm route once, with a throwaway organization, and closes the browser', async () => {
  const fake = fakeBrowser();
  await Warm.warmWeb('https://eggers-dev.localhost:1355', fake.launch);
  expect(fake.visited).toEqual(
    Warm.warmRoutes.map((route) => `https://eggers-dev.localhost:1355${route}`),
  );
  expect(fake.cookies()).toEqual([
    {
      name: 'dev-organization-id',
      value: expect.stringMatching(/^journey-warm-/u),
      url: 'https://eggers-dev.localhost:1355',
    },
  ]);
  expect(fake.closed()).toBe(true);
});

test('warmWeb names the route that fails and still closes the browser', async () => {
  const fake = fakeBrowser('/studio/bank');
  await expect(Warm.warmWeb('https://eggers-dev.localhost:1355', fake.launch)).rejects.toThrow(
    'Warming /studio/bank on https://eggers-dev.localhost:1355 failed',
  );
  expect(fake.visited).toEqual([
    'https://eggers-dev.localhost:1355/studio',
    'https://eggers-dev.localhost:1355/studio/bank',
  ]);
  expect(fake.closed()).toBe(true);
});
