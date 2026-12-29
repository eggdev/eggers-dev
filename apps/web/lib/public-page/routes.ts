import * as PublicPageHtml from '@features/public-page/model/public-page-html';
import * as PublicReferencesHtml from '@features/public-page/model/public-references-html';
import type { PublicReferencesPage } from '@features/public-page/model/public-references-screen';
import { publicLlmsTxtOf } from '@repo/chat/contract/llms-txt';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import { resumePdf } from '@repo/jobs/contract/resume-pdf';

import * as Boot from '@/lib/boot-script';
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
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><meta name="color-scheme" content="light dark">${Seo.renderHeadTags(head)}<script>${Boot.schemeBoot}</script>${preloadTags}${styleTags}</head><body class="bg-bg text-fg">${PublicPageHtml.renderPublicPageBodyHtml(page)}${bootstrap}</body></html>`;
}

function renderReferencesDocument(page: PublicReferencesPage, assets: PublicPageAssets): string {
  const styleTags = assets.styles.map((href) => `<link rel="stylesheet" href="${href}">`).join('');
  const preloadTags = assets.preloads
    .map((href) => `<link rel="modulepreload" crossorigin href="${href}">`)
    .join('');
  const title = `References — ${page.ownerName}`;
  const description = `Work references for ${page.ownerName}. Request an introduction.`;
  const headTags = [
    `<title>${PublicPageHtml.escapeHtml(title)}</title>`,
    `<meta name="description" content="${PublicPageHtml.escapeHtml(description)}">`,
    `<meta name="robots" content="noindex, nofollow">`,
  ].join('');
  const bootstrap = `<script id="public-references-data" type="application/json">${Seo.scriptJson(page)}</script>${assets.scripts
    .map((src) => `<script type="module" src="${src}"></script>`)
    .join('')}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><meta name="color-scheme" content="light dark">${headTags}<script>${Boot.schemeBoot}</script>${preloadTags}${styleTags}</head><body class="bg-bg text-fg">${PublicReferencesHtml.renderPublicReferencesBodyHtml(page)}${bootstrap}</body></html>`;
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

async function handlePublicReferencesPage(
  request: Request,
  env: ApiEnv,
  assets: PublicPageAssets,
): Promise<Response> {
  const [profile, references] = await Promise.all([
    ReadPublic.readProfile(env, request),
    ReadPublic.readPublicReferences(env, request),
  ]);
  if (references === 'unavailable') {
    return new Response(null, {
      status: 503,
      headers: { 'retry-after': '30', 'cache-control': 'no-store' },
    });
  }
  const ownerName =
    profile && profile !== 'unavailable' && profile.name.trim() !== ''
      ? profile.name.trim()
      : 'Brendan Eggers';
  const ownerFirst = ownerName.split(/\s+/u)[0] ?? 'Brendan';
  const page: PublicReferencesPage = {
    ownerName,
    ownerFirst,
    references: [...references],
  };
  const html = renderReferencesDocument(page, assets);
  const hashes = await Security.inlineScriptHashes(html);
  return maybeHead(
    request.method,
    html,
    Security.htmlSecurityHeaders(hashes, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'private, no-cache',
      'x-robots-tag': 'noindex, nofollow',
    }),
  );
}

async function handlePublicReferencesApi(request: Request, env: ApiEnv): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  const references = await ReadPublic.readPublicReferences(env, request);
  if (references === 'unavailable') {
    return Response.json(
      { reason: 'References could not be read right now. Try again in a minute.' },
      { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } },
    );
  }
  return maybeHead(request.method, JSON.stringify({ references }), {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
}

function handlePublicReferenceRequest(request: Request, env: ApiEnv): Promise<Response> {
  if (request.method === 'POST') {
    return ReadPublic.forwardIntroRequest(env, request);
  }
  return Promise.resolve(new Response(null, { status: 405, headers: { allow: 'POST' } }));
}

/** Handles the public Worker/dev routes; returns null for Studio or static asset paths. */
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
  if (pathname === '/public/references') {
    return handlePublicReferencesApi(request, env);
  }
  if (pathname === '/public/references/request') {
    return handlePublicReferenceRequest(request, env);
  }
  if (pathname === '/references' && readOnly) {
    return handlePublicReferencesPage(request, env, assets);
  }
  if (pathname === '/' && readOnly) {
    return handleHome(request, env, assets);
  }
  return Promise.resolve(null);
}
