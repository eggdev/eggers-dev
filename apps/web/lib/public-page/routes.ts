import * as PublicPageHtml from '@features/public-page/model/public-page-html';
import { publicLlmsTxtOf } from '@repo/chat/contract/llms-txt';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import { resumePdf } from '@repo/jobs/contract/resume-pdf';

import * as Crawl from '@/lib/public-page/crawl';
import * as ReadPublic from '@/lib/public-page/read-public';
import type { ApiEnv } from '@/lib/public-page/read-public';
import * as Seo from '@/lib/public-page/seo';
import * as SiteOrigin from '@/lib/public-page/site-origin';
import { readPublicPage } from '@/lib/public-page/source';
import * as Security from '@/lib/security-headers';

export type PublicPageAssets = {
  readonly scripts: ReadonlyArray<string>;
  readonly styles: ReadonlyArray<string>;
  readonly preloads: ReadonlyArray<string>;
};

const schemeBoot = `<script>(function(){try{var d=document.documentElement,c=localStorage.getItem('eggers-dev:scheme'),q=matchMedia('(prefers-color-scheme: dark)');d.classList.toggle('dark',c==='dark'||(c!=='light'&&q.matches));var s=new URLSearchParams(location.search).get('slop');if(s==='1'||s==='0')localStorage.setItem('eggers-dev:slop-sans',s==='1'?'on':'off');if(localStorage.getItem('eggers-dev:slop-sans')==='on')d.dataset.slopSans='on';}catch(e){}})();</script>`;

function renderPublicDocument(
  page: Parameters<typeof Seo.seoOf>[0],
  origin: string | null,
  assets: PublicPageAssets,
): string {
  const head = Seo.seoOf(page, origin);
  const styleTags = assets.styles.map((href) => `<link rel="stylesheet" href="${href}">`).join('');
  const preloadTags = assets.preloads
    .map((href) => `<link rel="modulepreload" crossorigin href="${href}">`)
    .join('');
  const bootstrap =
    page && page.chat
      ? `<script id="public-page-data" type="application/json">${Seo.scriptJson(page)}</script>${assets.scripts
          .map((src) => `<script type="module" src="${src}"></script>`)
          .join('')}`
      : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><meta name="color-scheme" content="light dark">${Seo.renderHeadTags(head)}${schemeBoot}${preloadTags}${styleTags}</head><body class="bg-bg text-fg">${PublicPageHtml.renderPublicPageBodyHtml(page)}${bootstrap}</body></html>`;
}

function maybeHead(
  method: string,
  body: string | Uint8Array,
  headers: HeadersInit,
  status = 200,
): Response {
  const payload = method === 'HEAD' ? null : body;
  return new Response(
    typeof payload === 'string' || payload === null ? payload : new Uint8Array(payload),
    {
      status,
      headers,
    },
  );
}

async function handleSitemap(request: Request, env: ApiEnv): Promise<Response> {
  const result = await readPublicPage(env, request);
  if (!result.ok) {
    return result.response;
  }
  const xml = Crawl.sitemapXml(result.page, SiteOrigin.siteOrigin(request, env.SITE_ORIGIN));
  return maybeHead(request.method, xml, {
    'content-type': 'application/xml; charset=utf-8',
    'cache-control': 'no-cache',
  });
}

async function handleResumePdf(request: Request, env: ApiEnv): Promise<Response> {
  const resume = await ReadPublic.readPublicResume(env, request);
  if (resume === 'unavailable') {
    return new Response(null, {
      status: 503,
      headers: { 'retry-after': '30', 'cache-control': 'no-store' },
    });
  }
  if (resume === null) {
    return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  }
  return maybeHead(request.method, resumePdf(resume), {
    'content-type': 'application/pdf',
    'content-disposition': `inline; filename="${ResumeFormat.resumeFileName(resume.name, '', 'pdf')}"`,
    'cache-control': 'private, no-cache',
    'x-content-type-options': 'nosniff',
  });
}

async function handleLlmsTxt(request: Request, env: ApiEnv): Promise<Response> {
  const [profile, bank] = await Promise.all([
    ReadPublic.readProfile(env, request),
    ReadPublic.readBank(env, request),
  ]);
  if (profile === 'unavailable' || bank === 'unavailable') {
    return new Response(null, {
      status: 503,
      headers: { 'retry-after': '30', 'cache-control': 'no-store' },
    });
  }
  if (profile === null) {
    return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  }
  const body = publicLlmsTxtOf(profile, bank, SiteOrigin.siteOrigin(request, env.SITE_ORIGIN));
  return maybeHead(request.method, body, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'private, no-cache',
  });
}

async function handlePublicChat(request: Request, env: ApiEnv): Promise<Response> {
  if (request.method === 'POST') {
    return ReadPublic.forwardQuestion(env, request);
  }
  if (request.method === 'GET') {
    return Response.json(
      { connected: await ReadPublic.readChatStatus(env, request) },
      { headers: { 'cache-control': 'no-store' } },
    );
  }
  return new Response(null, { status: 405, headers: { allow: 'GET, POST' } });
}

async function handleHome(
  request: Request,
  env: ApiEnv,
  assets: PublicPageAssets,
): Promise<Response> {
  const result = await readPublicPage(env, request);
  if (!result.ok) {
    return result.response;
  }
  const html = renderPublicDocument(
    result.page,
    SiteOrigin.siteOrigin(request, env.SITE_ORIGIN),
    assets,
  );
  const hashes = await Security.inlineScriptHashes(html);
  return maybeHead(
    request.method,
    html,
    Security.htmlSecurityHeaders(hashes, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'private, no-cache',
    }),
  );
}

/** Handles the six public Worker/dev routes; returns null for Studio or static asset paths. */
export function handlePublicRequest(
  request: Request,
  env: ApiEnv,
  assets: PublicPageAssets,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  const readOnly = request.method === 'GET' || request.method === 'HEAD';

  if (pathname === '/robots.txt' && readOnly) {
    return Promise.resolve(
      maybeHead(request.method, Crawl.robotsTxt(SiteOrigin.siteOrigin(request, env.SITE_ORIGIN)), {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-cache',
      }),
    );
  }
  if (pathname === '/sitemap.xml' && readOnly) {
    return handleSitemap(request, env);
  }
  if (pathname === '/llms.txt' && readOnly) {
    return handleLlmsTxt(request, env);
  }
  if (pathname === '/resume.pdf' && readOnly) {
    return handleResumePdf(request, env);
  }
  if (pathname === '/public/chat') {
    return handlePublicChat(request, env);
  }
  if (pathname === '/' && readOnly) {
    return handleHome(request, env, assets);
  }
  return Promise.resolve(null);
}
