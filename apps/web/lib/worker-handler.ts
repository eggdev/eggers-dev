import * as StudioGate from '@features/studio/gate';

import { renderNotFoundHtml } from '@/lib/not-found-html';
import type { ApiEnv } from '@/lib/public-page/read-public';
import { handlePublicRequest } from '@/lib/public-page/routes';
import type { PublicPageAssets } from '@/lib/public-page/routes';
import * as Security from '@/lib/security-headers';

export type WorkerAssets = PublicPageAssets & {
  readonly studioHtml: string;
};

export type WorkerBindings = ApiEnv & {
  readonly ASSETS: { readonly fetch: (request: Request) => Promise<Response> };
};

function withNoIndex(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('x-robots-tag', 'noindex, nofollow');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Builds the web Worker fetch handler so production and tests exercise the
 * exact same routing order: public SSR/endpoints first, then static assets,
 * then registered Studio routes (including dotted company IDs), then 404.
 */
export function createWorkerHandler(assets: WorkerAssets) {
  let studioHashesPromise: Promise<ReadonlyArray<string>> | undefined;
  const getStudioHashes = () => {
    studioHashesPromise ??= Security.inlineScriptHashes(assets.studioHtml);
    return studioHashesPromise;
  };

  return {
    async fetch(request: Request, env: WorkerBindings): Promise<Response> {
      const publicResponse = await handlePublicRequest(request, env, assets);
      if (publicResponse) {
        return publicResponse;
      }

      const url = new URL(request.url);
      if (request.method === 'GET' || request.method === 'HEAD') {
        const location = StudioGate.legacyWritingLocation(url.pathname, url.search);
        if (location) {
          return new Response(null, { status: 308, headers: { location } });
        }
      }
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404 || !['GET', 'HEAD'].includes(request.method)) {
        return asset;
      }
      if (Security.isKnownStudioPath(url.pathname)) {
        return new Response(request.method === 'HEAD' ? null : assets.studioHtml, {
          status: 200,
          headers: Security.htmlSecurityHeaders(await getStudioHashes(), {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-cache',
            'x-robots-tag': 'noindex, nofollow',
          }),
        });
      }
      if (url.pathname.startsWith('/assets/') || /\.[^/]+$/u.test(url.pathname)) {
        return withNoIndex(asset);
      }
      return new Response(request.method === 'HEAD' ? null : renderNotFoundHtml(assets.styles), {
        status: 404,
        headers: Security.htmlSecurityHeaders([], {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-robots-tag': 'noindex, nofollow',
        }),
      });
    },
  };
}
