import { expect, test } from 'bun:test';
import path from 'node:path';

import * as Routes from '@repo/application/ui/routes';
import { Option } from 'effect';

import { devRouteAction } from '@/lib/dev-route-policy';
import * as Security from '@/lib/security-headers';
import { createWorkerHandler } from '@/lib/worker-handler';
import * as StudioScreens from '@/src/studio-screens';

const assets = {
  scripts: ['/assets/public.js'],
  styles: ['/assets/app.css'],
  preloads: [],
  studioHtml:
    '<!doctype html><html><head><script>window.__boot=1;</script></head><body><div id="app"></div></body></html>',
};

const env = {
  ASSETS: {
    fetch: () => Promise.resolve(new Response('Not found', { status: 404 })),
  },
};

test('worker returns 200 for registered dotted company routes on GET and HEAD, 404 otherwise', async () => {
  const handler = createWorkerHandler(assets);
  const okPaths = [
    '/studio/companies/acme',
    '/studio/companies/org.acme',
    '/studio/companies/board.lever.acme',
    '/studio/companies/board.lever.eu.acme',
  ];
  for (const pathname of okPaths) {
    for (const method of ['GET', 'HEAD'] as const) {
      const response = await handler.fetch(
        new Request(`https://eggers.dev${pathname}`, { method }),
        env,
      );
      expect(response.status, `${method} ${pathname}`).toBe(200);
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(response.headers.get('content-security-policy')).toContain(
        "script-src 'self' 'sha256-",
      );
      const text = await response.text();
      expect(method === 'HEAD' ? text === '' : text.includes('window.__boot=1')).toBe(true);
    }
  }

  for (const method of ['GET', 'HEAD'] as const) {
    const unknown = await handler.fetch(
      new Request('https://eggers.dev/studio/unknown', { method }),
      env,
    );
    expect(unknown.status).toBe(404);
    expect(unknown.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(unknown.headers.get('content-security-policy')).toContain("default-src 'self'");

    for (const assetPath of ['/assets/unavailable.png', '/missing.html']) {
      const missing = await handler.fetch(
        new Request(`https://eggers.dev${assetPath}`, { method }),
        env,
      );
      expect(missing.status, `${method} ${assetPath}`).toBe(404);
      expect(missing.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    }
  }
});

test('devRouteAction serves dotted Studio routes, 404s missing assets, and passes existing public files', () => {
  const publicDir = path.resolve(import.meta.dirname, '../public');
  const opts = {
    publicDir,
    apiPaths: ['/sync', '/studio/query/'],
    isKnownStudioPath: Security.isKnownStudioPath,
  };
  expect(devRouteAction('/studio/companies/org.acme', opts)).toBe('studio');
  expect(devRouteAction('/studio/companies/board.lever.acme', opts)).toBe('studio');
  expect(devRouteAction('/missing.html', opts)).toBe('not-found-asset');
  expect(devRouteAction('/assets/unavailable.png', opts)).toBe('not-found-asset');
  expect(devRouteAction('/studio/unknown', opts)).toBe('not-found-html');
  expect(devRouteAction('/fonts/InterVariable.woff2', opts)).toBe('passthrough');
  expect(devRouteAction('/studio/query/jobs', opts)).toBe('passthrough');
  expect(devRouteAction('/../package.json', opts)).toBe('not-found-asset');
});

test('studio-screens passes companiesRev to Job and resumesRev to Profile', () => {
  const jobRoute = Option.getOrThrow(Routes.WebRoute.parse('/studio/jobs/job-1'));
  const profileRoute = Option.getOrThrow(Routes.WebRoute.parse('/studio/profile'));
  expect([
    StudioScreens.pulseForRoute(jobRoute, {
      jobsRev: 1,
      companiesRev: 0,
      resumesRev: 2,
      boardsRev: 0,
    }),
    StudioScreens.pulseForRoute(jobRoute, {
      jobsRev: 1,
      companiesRev: 5,
      resumesRev: 2,
      boardsRev: 0,
    }),
    StudioScreens.pulseForRoute(profileRoute, {
      jobsRev: 0,
      companiesRev: 0,
      resumesRev: 0,
      boardsRev: 0,
    }),
    StudioScreens.pulseForRoute(profileRoute, {
      jobsRev: 0,
      companiesRev: 0,
      resumesRev: 3,
      boardsRev: 0,
    }),
  ]).toEqual([3, 8, 0, 3]);
});
