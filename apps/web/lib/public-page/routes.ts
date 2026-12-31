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
import * as Writing from '@/lib/public-page/writing-data';
import * as WritingHtml from '@/lib/public-page/writing-html';
import { articleHead } from '@/lib/public-page/writing-seo';
import * as Security from '@/lib/security-headers';

export type PublicPageAssets = {
  readonly scripts: ReadonlyArray<string>;
  readonly styles: ReadonlyArray<string>;
  readonly preloads: ReadonlyArray<string>;
  readonly revision?: string;
};

const appearanceScript = `<script>${Boot.schemeBoot}</script>`;

function publicDocument(
  head: Seo.PageHead,
  styles: ReadonlyArray<string>,
  body: string,
  extraHead = '',
  bootstrap = '',
): string {
  const styleTags = styles
    .map((href) => `<link rel="stylesheet" href="${PublicPageHtml.escapeHtml(href)}">`)
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><meta name="color-scheme" content="light dark">${Seo.renderHeadTags(head)}${extraHead}${styleTags}</head><body class="bg-bg text-fg">${body}${bootstrap}</body></html>`;
}

function renderPublicDocument(
  page: Parameters<typeof Seo.seoOf>[0],
  origin: string | null,
  assets: PublicPageAssets,
  writing: ReturnType<typeof WritingHtml.homeWriting>,
): string {
  const head = Seo.seoOf(page, origin);
  const preloadTags = assets.preloads
    .map(
      (href) => `<link rel="modulepreload" crossorigin href="${PublicPageHtml.escapeHtml(href)}">`,
    )
    .join('');
  const scriptTags = assets.scripts
    .map((src) => `<script type="module" src="${PublicPageHtml.escapeHtml(src)}"></script>`)
    .join('');
  let bootstrap = '';
  if (page && page.chat) {
    bootstrap = `<script id="public-page-data" type="application/json">${Seo.scriptJson(page)}</script>${scriptTags}`;
  } else if (writing) {
    bootstrap = scriptTags;
  }
  return publicDocument(
    head,
    assets.styles,
    PublicPageHtml.renderPublicPageBodyHtml(page, writing),
    appearanceScript + preloadTags,
    bootstrap,
  );
}

function renderReferencesDocument(page: PublicReferencesPage, assets: PublicPageAssets): string {
  const preloadTags = assets.preloads
    .map(
      (href) => `<link rel="modulepreload" crossorigin href="${PublicPageHtml.escapeHtml(href)}">`,
    )
    .join('');
  const head: Seo.PageHead = {
    title: `References — ${page.ownerName}`,
    description: `Work references for ${page.ownerName}. Request an introduction.`,
    robots: 'noindex, nofollow',
    meta: [],
  };
  const bootstrap = `<script id="public-references-data" type="application/json">${Seo.scriptJson(page)}</script>${assets.scripts
    .map((src) => `<script type="module" src="${PublicPageHtml.escapeHtml(src)}"></script>`)
    .join('')}`;
  return publicDocument(
    head,
    assets.styles,
    PublicReferencesHtml.renderPublicReferencesBodyHtml(page),
    appearanceScript + preloadTags,
    bootstrap,
  );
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
  const [profile, posts] = await Promise.all([
    ReadPublic.readProfile(env, request),
    ReadPublic.listWriting(env, request),
  ]);
  if (profile === 'unavailable' || posts === 'unavailable') {
    return new Response(null, {
      status: 503,
      headers: { 'retry-after': '30', 'cache-control': 'no-store' },
    });
  }
  const xml = Crawl.sitemapXml(profile, SiteOrigin.siteOrigin(request, env.SITE_ORIGIN), posts);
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
  const [result, posts] = await Promise.all([
    readPublicPage(env, request),
    ReadPublic.listWriting(env, request, 5),
  ]);
  if (!result.ok) {
    return request.method === 'HEAD' ? new Response(null, result.response) : result.response;
  }
  const html = renderPublicDocument(
    result.page,
    SiteOrigin.siteOrigin(request, env.SITE_ORIGIN),
    assets,
    posts === 'unavailable'
      ? undefined
      : WritingHtml.homeWriting(posts, { chat: Boolean(result.page?.chat) }),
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

function writingResponse(
  request: Request,
  styles: ReadonlyArray<string>,
  head: Seo.PageHead,
  body: string,
  status = 200,
): Response {
  return maybeHead(
    request.method,
    request.method === 'HEAD' ? '' : publicDocument(head, styles, body),
    Security.htmlSecurityHeaders([], {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': status === 200 ? 'private, no-cache' : 'no-store',
      ...(head.robots.startsWith('noindex') ? { 'x-robots-tag': head.robots } : {}),
      ...(status === 503 ? { 'retry-after': '30' } : {}),
    }),
    status,
  );
}

function writingFailure(
  request: Request,
  styles: ReadonlyArray<string>,
  status: 404 | 503,
): Response {
  const { title, body } = WritingHtml.writingError(status);
  return writingResponse(
    request,
    styles,
    { title, robots: 'noindex, nofollow', meta: [] },
    body,
    status,
  );
}

async function handleWriting(
  request: Request,
  env: ApiEnv,
  pathname: string,
  styles: ReadonlyArray<string>,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, {
      status: 405,
      headers: { allow: 'GET, HEAD', 'cache-control': 'no-store' },
    });
  }
  const origin = SiteOrigin.siteOrigin(request, env.SITE_ORIGIN);
  if (pathname === '/writing') {
    const posts = await ReadPublic.listWriting(env, request);
    if (posts === 'unavailable') {
      return writingFailure(request, styles, 503);
    }
    const head: Seo.PageHead = {
      title: 'Writing',
      robots: posts.some((post) => post.showInSearch) ? 'index, follow' : 'noindex, follow',
      ...(origin ? { canonical: `${origin}/writing` } : {}),
      meta: [],
    };
    return writingResponse(
      request,
      styles,
      head,
      request.method === 'HEAD' ? '' : WritingHtml.archiveBody(posts),
    );
  }
  const post = await ReadPublic.readArticle(env, request, pathname.slice('/writing/'.length));
  if (post === 'unavailable' || post === null) {
    return writingFailure(request, styles, post === null ? 404 : 503);
  }
  return writingResponse(
    request,
    styles,
    articleHead(post, origin),
    request.method === 'HEAD' ? '' : WritingHtml.articleBody(post),
  );
}

function normalizeWebRevision(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? '';
  return /^[0-9a-f]{7,40}$/iu.test(trimmed) ? trimmed.toLowerCase() : 'dev';
}

async function handleVersion(
  request: Request,
  env: ApiEnv,
  assets: PublicPageAssets,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, {
      status: 405,
      headers: { allow: 'GET, HEAD', 'cache-control': 'no-store' },
    });
  }
  const revision = normalizeWebRevision(env.BUILD_SHA ?? assets.revision);
  const apiRevision = await ReadPublic.readApiRevision(env, request);
  const payload = JSON.stringify({
    service: 'eggers-dev-web',
    revision,
    apiRevision,
  });
  return maybeHead(request.method, payload, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-eggers-revision': revision,
  });
}

/** Handles public Worker/dev routes and returns null for Studio or static asset paths. */
export function handlePublicRequest(
  request: Request,
  env: ApiEnv,
  assets: PublicPageAssets,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  const readOnly = request.method === 'GET' || request.method === 'HEAD';

  if (pathname === '/version') {
    return handleVersion(request, env, assets);
  }

  if (Writing.isWritingPath(pathname)) {
    return handleWriting(request, env, pathname, assets.styles);
  }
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
