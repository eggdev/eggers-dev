import { expect, test } from 'bun:test';

import { inRepo } from '@tools/testing/in-repo';
import {
  builtFiles,
  pageFor,
  precache,
  precacheList,
  serviceWorkerSource,
  syncChunks,
  syncChunksMarker,
  unredirected,
  withSyncChunks,
} from '@tools/web/service-worker';
import type { Manifest } from '@tools/web/service-worker';

const manifest: Manifest = {
  'virtual:entry': {
    file: 'assets/entry-a.js',
    imports: ['_react-b.js'],
  },
  '_react-b.js': { file: 'assets/react-b.js' },
  '../../packages/sync/runtime/transport.ts': {
    file: 'assets/transport-e.js',
    isDynamicEntry: true,
    imports: ['_effect-f.js', '_react-b.js'],
  },
  '_effect-f.js': { file: 'assets/effect-f.js' },
};

/** A built page that loads the entry chunk. */
const page = `<script>${syncChunksMarker}</script><script type="module" src="/assets/entry-a.js" async=""></script>`;

/** The cache name that a generated worker uses. */
const cacheNameOf = (source: string) => /const cacheName = '([^']+)'/u.exec(source)?.[1];

test('the built files are each file to serve, without build data and the worker itself', async () => {
  const files = await inRepo(
    {
      'index.html': '',
      'polls.html': '',
      'assets/entry-a.js': '',
      '.vite/manifest.json': '{}',
      'sw.js': '',
    },
    (dist) => builtFiles(dist).toSorted(),
  );
  expect(files).toEqual(['assets/entry-a.js', 'index.html', 'polls.html']);
});

test('the precache list holds each page and file of the build once, and `/` for the home page', () => {
  expect(precacheList(['index.html', 'polls.html', 'assets/entry-a.js'])).toEqual([
    '/',
    '/assets/entry-a.js',
    '/index.html',
    '/polls.html',
  ]);
  expect(precacheList(['assets/entry-a.js'])).toEqual(['/assets/entry-a.js']);
});

test('the sync chunks are the transport and its imports, without first-screen chunks', () => {
  expect(syncChunks(manifest, page)).toEqual(['/assets/effect-f.js', '/assets/transport-e.js']);
});

test('a new build gets a new cache name, and the worker caches the list it was given', () => {
  const one = serviceWorkerSource(['/', '/assets/a.js']);
  const two = serviceWorkerSource(['/', '/assets/b.js']);
  expect(cacheNameOf(one)).not.toBe(cacheNameOf(two));
  expect(one).toContain('const urls = ["/","/assets/a.js"]');
});

test('a navigation gets the page of its path, or the home page', () => {
  const urls = ['/', '/index.html', '/polls.html', '/team/index.html'];
  expect(serviceWorkerSource(urls)).toContain('pageFor(urls, url.pathname)');
  expect(
    ['/', '/polls', '/polls/', '/team', '/missing'].map((path) => pageFor(urls, path)),
  ).toEqual(['/index.html', '/polls.html', '/polls.html', '/team/index.html', '/index.html']);
});

test('the build writes the sync chunks into the boot script, and needs the marker', () => {
  const html = `<script>${syncChunksMarker}</script>`;
  expect(withSyncChunks(html, ['/assets/transport-e.js'])).toBe(
    '<script>const syncChunks = ["/assets/transport-e.js"];</script>',
  );
  expect(() => withSyncChunks('<script></script>', [])).toThrow('Restore it from the template');
});

test('a page that came through a redirect is cached and served as a plain copy', async () => {
  const plain = new Response('page');
  expect(await unredirected(plain)).toBe(plain);
  const copy = await unredirected({
    redirected: true,
    status: 200,
    statusText: 'OK',
    headers: new Headers({ 'content-type': 'text/html' }),
    blob: () => Promise.resolve(new Blob(['studio'])),
  });
  expect(copy.redirected).toBe(false);
  expect(copy.headers.get('content-type')).toBe('text/html');
  expect(await new Response(await copy.blob()).text()).toBe('studio');
  const source = serviceWorkerSource(['/studio/index.html']);
  expect(source).toContain('cached ? unredirected(cached) : fetch(event.request)');
  expect(source).toContain('precache(cache, urls)');
});

/** A fake network: a studio page that Access refuses, a missing file, and files that answer. */
function fakeGet(url: string) {
  if (url === '/studio/index.html') {
    return Promise.reject(new TypeError('Access sends a stranger to its sign-in'));
  }
  const missing = url === '/missing.js';
  return Promise.resolve(new Response(missing ? null : 'file', { status: missing ? 404 : 200 }));
}

test('a file that fails to cache leaves the rest of the build cached', async () => {
  const stored: Array<string> = [];
  const cache = {
    put: (url: string) => {
      stored.push(url);
      return Promise.resolve();
    },
  };
  const results = await precache(
    cache,
    ['/assets/a.js', '/studio/index.html', '/missing.js', '/polls.html'],
    fakeGet,
  );
  expect(results.map((result) => result.status)).toEqual([
    'fulfilled',
    'rejected',
    'rejected',
    'fulfilled',
  ]);
  expect(stored).toEqual(['/assets/a.js', '/polls.html']);
});
