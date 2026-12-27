import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

export type DevRouteAction = 'passthrough' | 'studio' | 'not-found-asset' | 'not-found-html';

const vitePrefixes = ['/@', '/src/', '/lib/', '/node_modules/', '/__'];
const viteEntries = new Set(['/', '/index.html', '/public.html', '/global.css']);

function isExistingPublicFile(publicDir: string, pathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // Malformed escapes cannot name an allowed development route.
    return false;
  }
  const relative = decoded.replace(/^\/+/u, '');
  if (!relative || relative.includes('\0')) {
    return false;
  }
  const rootDir = path.resolve(publicDir);
  const resolved = path.resolve(rootDir, relative);
  if (!resolved.startsWith(`${rootDir}${path.sep}`)) {
    return false;
  }
  return existsSync(resolved) && statSync(resolved).isFile();
}

/**
 * Decides how Vite dev middleware handles a GET/HEAD request before SPA
 * fallback runs, keeping registered dotted Studio routes working and returning
 * real 404s for missing assets and HTML files.
 */
export function devRouteAction(
  pathname: string,
  options: {
    readonly publicDir: string;
    readonly apiPaths: ReadonlyArray<string>;
    readonly isKnownStudioPath: (path: string) => boolean;
  },
): DevRouteAction {
  if (
    viteEntries.has(pathname) ||
    vitePrefixes.some((prefix) => pathname.startsWith(prefix)) ||
    options.apiPaths.some((prefix) => pathname === prefix || pathname.startsWith(prefix)) ||
    isExistingPublicFile(options.publicDir, pathname)
  ) {
    return 'passthrough';
  }
  if (options.isKnownStudioPath(pathname)) {
    return 'studio';
  }
  if (pathname.startsWith('/assets/') || /\.[^/]+$/u.test(pathname)) {
    return 'not-found-asset';
  }
  return 'not-found-html';
}
