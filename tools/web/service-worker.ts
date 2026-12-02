import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { firstScreen } from '@tools/check-bundle';

/**
 * The build step after the web build of a client app: `bun
 * tools/web/service-worker.ts <built client folder>`. It writes `sw.js`, a
 * service worker that precaches every file of the build, so a warm visit
 * loads nothing from the network. It also writes the sync chunks into the
 * boot script of each page, so a warm visit can preload them from the cache.
 * It reads the files of the folder and the manifest of Vite, so it works for
 * a One build and for a plain Vite build. See docs/principles/fast-first-load.md.
 */

export type Manifest = Record<
  string,
  {
    readonly file: string;
    readonly isDynamicEntry?: boolean;
    readonly imports?: ReadonlyArray<string>;
  }
>;

/** The marker in the boot script that the build replaces with the sync chunks. */
export const syncChunksMarker = 'const syncChunks = [];';

/** Each file of a built client folder, as a path from it. A folder that starts with a dot holds build data, not a file to serve. */
export function builtFiles(dist: string, folder = ''): Array<string> {
  return readdirSync(path.join(dist, folder), { withFileTypes: true }).flatMap((entry) => {
    const name = path.posix.join(folder, entry.name);
    if (entry.isDirectory()) {
      return entry.name.startsWith('.') ? [] : builtFiles(dist, name);
    }
    return name === 'sw.js' ? [] : [name];
  });
}

/** Every URL of the build: each page, chunk, style sheet and asset, and `/` for the home page. */
export function precacheList(files: ReadonlyArray<string>): Array<string> {
  const urls = files.map((file) => `/${file}`);
  return [...new Set(urls.includes('/index.html') ? ['/', ...urls] : urls)].toSorted();
}

/**
 * The chunks of the sync transport: the dynamic entry of
 * `packages/sync/runtime/transport.ts` and each chunk it imports, without the
 * chunks that the first screen of the page already loads.
 */
export function syncChunks(manifest: Manifest, html: string): Array<string> {
  const first = new Set(firstScreen(html, manifest));
  const found = new Set<string>();
  const visit = (key: string) => {
    const chunk = manifest[key];
    if (!chunk || found.has(chunk.file)) {
      return;
    }
    found.add(chunk.file);
    for (const next of chunk.imports ?? []) {
      visit(next);
    }
  };
  for (const [key, chunk] of Object.entries(manifest)) {
    if (chunk.isDynamicEntry && key.endsWith('packages/sync/runtime/transport.ts')) {
      visit(key);
    }
  }
  return [...found]
    .filter((file) => !first.has(file))
    .map((file) => `/${file}`)
    .toSorted();
}

/**
 * The cached page of a navigation: `/studio.html` for `/studio`, and the home
 * page when the path has no page. The worker runs the source of this function.
 */
export function pageFor(urls: ReadonlyArray<string>, pathname: string): string {
  const base = pathname.replace(/\/$/u, '');
  return (
    [`${base}.html`, `${base}/index.html`].find((page) => urls.includes(page)) ?? '/index.html'
  );
}

/** The parts of a fetched response that a plain copy needs. */
type Fetched = Pick<Response, 'redirected' | 'status' | 'statusText' | 'headers' | 'blob'>;

/** Where the worker keeps a page: the Cache API in the browser. */
type PageCache = { readonly put: (url: string, response: Response) => Promise<void> };

/**
 * The response without its redirect. Workers Assets answers `/studio.html` with
 * a redirect to `/studio`, so a cached page carries `redirected`. A browser
 * refuses a redirected response for a navigation and shows ERR_FAILED, so the
 * worker stores and serves a plain copy. The worker runs the source of this
 * function.
 */
export async function unredirected<R extends Fetched>(response: R): Promise<R | Response> {
  if (!response.redirected) {
    return response;
  }
  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/**
 * Caches each file of the build that answers 200, as a plain copy. A file that
 * fails, such as a studio page that Cloudflare Access sends to its sign-in,
 * stays out, and the rest still cache. The worker runs the source of this
 * function.
 */
export function precache(
  cache: PageCache,
  urls: ReadonlyArray<string>,
  get: (url: string) => Promise<Response> = fetch,
) {
  return Promise.allSettled(
    urls.map(async (url) => {
      const response = await get(url);
      if (!response.ok) {
        throw new Error(`${url} answered ${response.status}`);
      }
      const copy = await unredirected(response);
      await cache.put(url, copy);
    }),
  );
}

/**
 * The service worker. It caches the build on install, as plain copies, and
 * deletes the caches of older builds on activate. A request for a build file gets the cached copy
 * first. A navigation gets the cached page of its path, such as `/studio.html`
 * for `/studio`, or the home page when the path has no page. Every other
 * request, such as the sync socket, goes to the network.
 */
export function serviceWorkerSource(urls: ReadonlyArray<string>): string {
  const version = Bun.hash(urls.join('\n')).toString(36);
  return `// Generated by tools/web/service-worker.ts. Do not edit.
const cacheName = 'build-${version}';
const urls = ${JSON.stringify(urls)};
const pageFor = ${pageFor.toString()};
const unredirected = ${unredirected.toString()};
const precache = ${precache.toString()};
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => precache(cache, urls)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith('build-') && name !== cacheName).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = event.request.mode === 'navigate' ? pageFor(urls, url.pathname) : url.pathname;
  if (!urls.includes(key)) return;
  event.respondWith(caches.match(key).then((cached) => (cached ? unredirected(cached) : fetch(event.request))));
});
`;
}

/** The HTML with the sync chunks in the boot script, so a warm visit can preload them. */
export function withSyncChunks(html: string, chunks: ReadonlyArray<string>): string {
  if (!html.includes(syncChunksMarker)) {
    throw new Error(
      `A page has no \`${syncChunksMarker}\` in its boot script. Restore it from the template.`,
    );
  }
  return html.replace(syncChunksMarker, `const syncChunks = ${JSON.stringify(chunks)};`);
}

if (import.meta.main) {
  const dist = path.resolve(process.argv[2] ?? 'dist');
  const manifest: Manifest = JSON.parse(
    readFileSync(path.join(dist, '.vite/manifest.json'), 'utf-8'),
  );
  const files = builtFiles(dist);
  const pages = files.filter((file) => file.endsWith('.html'));
  for (const page of pages) {
    const file = path.join(dist, page);
    const html = readFileSync(file, 'utf-8');
    writeFileSync(file, withSyncChunks(html, syncChunks(manifest, html)));
  }
  // The pages changed, and the worker names its cache by the list alone, so the list is read first.
  writeFileSync(path.join(dist, 'sw.js'), serviceWorkerSource(precacheList(files)));
  console.log(`Wrote ${path.join(dist, 'sw.js')} and the sync chunks in ${pages.length} pages.`);
}
