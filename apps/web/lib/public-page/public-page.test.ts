import { describe, expect, test } from 'bun:test';

import * as PublicPageHtml from '@features/public-page/model/public-page-html';
import type { PublicPage } from '@features/public-page/model/public-page-source';

import * as Crawl from '@/lib/public-page/crawl';
import * as Routes from '@/lib/public-page/routes';
import * as Seo from '@/lib/public-page/seo';
import * as SiteOrigin from '@/lib/public-page/site-origin';
import * as WritingHtml from '@/lib/public-page/writing-html';

const samplePage: PublicPage = {
  name: 'Ada Lovelace',
  first: 'Ada',
  headline: 'Mathematician & Engineer',
  pitch: 'Building analytical engines.',
  contact: {
    email: 'ada@example.com',
    place: 'London',
    links: [{ label: 'GitHub', url: 'https://github.com/ada' }],
  },
  chat: true,
  resume: true,
  updatedAt: '2026-12-01T00:00:00.000Z',
  search: {
    title: '',
    description: '',
    previewImage: '',
    showInSearch: true,
  },
};

const envWith = (profile: unknown, bank: unknown) => ({
  SITE_ORIGIN: 'https://eggers.dev',
  API: {
    fetch: (input: Request | string | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === '/public/profile') {
        return Promise.resolve(Response.json({ profile }));
      }
      if (url.pathname === '/public/bank') {
        return Promise.resolve(Response.json({ bank }));
      }
      return Promise.resolve(new Response(null, { status: 404 }));
    },
  },
});

describe('public page SSR and SEO', () => {
  test('renders not-set-up page with noindex when profile is null', () => {
    const html = PublicPageHtml.renderPublicPageBodyHtml(null);
    expect(html).toContain('This page is not set up');
    expect(html).not.toContain('public-chat-root');
    const head = Seo.seoOf(null, 'https://eggers.dev');
    expect(head.robots).toBe('noindex');
    expect(head.canonical).toBeUndefined();
    expect(head.jsonLd).toBeUndefined();
  });

  test('renders profile, contact links, resume PDF link, llms.txt link, and Spotlight chat mount', () => {
    const html = PublicPageHtml.renderPublicPageBodyHtml(samplePage);
    expect(html).toContain('Ada Lovelace');
    expect(html).toContain('mailto:ada@example.com');
    expect(html).toContain('/resume.pdf');
    expect(html).toContain('/references');
    expect(html).toContain('/llms.txt');
    expect(html).toContain('Ask Ada anything.');
    expect(html).toContain('id="public-chat-root"');
    expect(html).toContain('data-ssr-chat-shell="true"');
    expect(html.match(/<h1\b/gu)?.length).toBe(1);
  });

  // Evidence: apps/web/lib/public-page/writing-html.ts:27 renders the only public <nav>
  // (aria-label="Writing" via homeWriting); features/public-page/model/public-page-html.ts:90
  // is the renderPublicPageBodyHtml used below to assert the rendered page.
  test('renders the Writing nav with aria-label "Writing" when published posts are present', () => {
    const html = PublicPageHtml.renderPublicPageBodyHtml(
      samplePage,
      WritingHtml.homeWriting(
        [
          {
            title: 'A post',
            summary: '',
            slug: 'a-post',
            publishedAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
            showInSearch: true,
          },
        ],
        { chat: true },
      ),
    );
    expect(html).toContain('<nav aria-label="Writing">');
    expect(html).toContain('href="/writing/a-post"');
    expect(html).not.toContain('aria-label="Navigation"');
  });

  test('omits chat heading, mount, and inputs when chat is disabled while keeping /references and /llms.txt reachable', () => {
    const html = PublicPageHtml.renderPublicPageBodyHtml({ ...samplePage, chat: false });
    expect(html).toContain('<h1');
    expect(html).toContain('Ada Lovelace');
    expect(html).toContain('href="/references"');
    expect(html).toContain('href="/llms.txt"');
    expect(html).not.toContain('public-chat-root');
    expect(html).not.toContain('Ask Ada anything.');
    expect(html).not.toContain('<textarea');
    expect(html).not.toContain('<input');
  });

  test('serves /llms.txt for GET and HEAD and fails cleanly when missing or unavailable', async () => {
    const assets = { scripts: [], styles: [], preloads: [] };
    const emptyBank = {
      roles: [],
      projects: [],
      education: [],
      certifications: [],
      technologies: [],
    };
    const publicProfile = {
      name: 'Ada Lovelace',
      headline: 'Mathematician',
      pitch: 'Building analytical engines.',
      email: 'ada@example.com',
      phone: '',
      place: 'London',
      links: [{ label: 'GitHub', url: 'https://github.com/ada' }],
      searchTitle: '',
      searchDescription: '',
      previewImage: '',
      showInSearch: true,
      updatedAt: samplePage.updatedAt,
    };

    const getRes = await Routes.handlePublicRequest(
      new Request('https://eggers.dev/llms.txt'),
      envWith(publicProfile, emptyBank),
      assets,
    );
    expect(getRes?.status).toBe(200);
    expect(getRes?.headers.get('content-type')).toContain('text/plain');
    const body = await getRes?.text();
    expect(body).toContain('# Ada Lovelace');
    expect(body).toContain('Mathematician');

    const headRes = await Routes.handlePublicRequest(
      new Request('https://eggers.dev/llms.txt', { method: 'HEAD' }),
      envWith(publicProfile, emptyBank),
      assets,
    );
    expect(headRes?.status).toBe(200);
    expect(await headRes?.text()).toBe('');

    const missingRes = await Routes.handlePublicRequest(
      new Request('https://eggers.dev/llms.txt'),
      envWith(null, emptyBank),
      assets,
    );
    expect(missingRes?.status).toBe(404);

    const unavailableRes = await Routes.handlePublicRequest(
      new Request('https://eggers.dev/llms.txt'),
      {},
      assets,
    );
    expect(unavailableRes?.status).toBe(503);
  });

  test('escapes XSS sequences in profile text and JSON-LD', () => {
    const hostile: PublicPage = {
      ...samplePage,
      name: '<script>alert(1)</script>',
      pitch: 'a</script>b & c',
    };
    const html = PublicPageHtml.renderPublicPageBodyHtml(hostile);
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    const head = Seo.seoOf(hostile, 'https://eggers.dev');
    expect(head.jsonLd).toBeDefined();
    expect(head.jsonLd).not.toContain('</script>');
    expect(head.jsonLd).toContain(String.raw`\u003c`);
  });

  test('builds robots.txt, sitemap.xml, and origin from request headers', () => {
    const robots = Crawl.robotsTxt('https://eggers.dev');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Disallow: /studio');
    expect(robots).toContain('Sitemap: https://eggers.dev/sitemap.xml');

    const sitemap = Crawl.sitemapXml(
      { ...samplePage.search, updatedAt: samplePage.updatedAt },
      'https://eggers.dev',
    );
    expect(sitemap).toContain('<loc>https://eggers.dev/</loc>');
    expect(sitemap).toContain('<lastmod>2026-12-01T00:00:00.000Z</lastmod>');

    const hidden = Crawl.sitemapXml(
      { showInSearch: false, updatedAt: samplePage.updatedAt },
      'https://eggers.dev',
    );
    expect(hidden).not.toContain('<url>');

    const req = new Request('http://internal/path', {
      headers: { 'x-forwarded-host': 'eggers.dev', 'x-forwarded-proto': 'https' },
    });
    expect(SiteOrigin.originOf(req)).toBe('https://eggers.dev');
  });

  test('serves /references SSR and /public/references without leaking private emails, and enforces origin on POST', async () => {
    const assets = { scripts: ['/assets/public.js'], styles: ['/assets/app.css'], preloads: [] };
    const apiEnv = {
      SITE_ORIGIN: 'https://eggers.dev',
      API: {
        fetch: (input: Request | string | URL, init?: RequestInit) => {
          const url = new URL(input instanceof Request ? input.url : String(input));
          if (url.pathname === '/public/profile') {
            return Promise.resolve(
              Response.json({
                profile: {
                  name: 'Ada Lovelace',
                  headline: 'Engineer',
                  pitch: '',
                  email: '',
                  phone: '',
                  place: '',
                  links: [],
                  searchTitle: '',
                  searchDescription: '',
                  previewImage: '',
                  showInSearch: true,
                  updatedAt: samplePage.updatedAt,
                },
              }),
            );
          }
          if (url.pathname === '/public/references') {
            return Promise.resolve(
              Response.json({
                references: [
                  {
                    id: 'ref-1',
                    name: 'Avery Chen',
                    title: 'Co-Founder',
                    employer: 'Northstar Labs',
                  },
                ],
              }),
            );
          }
          if (url.pathname === '/public/references/request' && init?.method === 'POST') {
            return Promise.resolve(
              Response.json(
                {
                  id: 'intro-1',
                  status: 'pending',
                  referenceId: 'ref-1',
                  referenceName: 'Avery Chen',
                },
                { status: 201 },
              ),
            );
          }
          return Promise.resolve(new Response(null, { status: 404 }));
        },
      },
    };

    const pageRes = await Routes.handlePublicRequest(
      new Request('https://eggers.dev/references'),
      apiEnv,
      assets,
    );
    expect(pageRes?.status).toBe(200);
    expect(pageRes?.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(pageRes?.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    const html = (await pageRes?.text()) ?? '';
    expect(html).toContain('Avery Chen');
    expect(html).toContain('Co-Founder');
    expect(html).toContain('Northstar Labs');
    expect(html).toContain('id="public-references-data"');
    expect(html).not.toContain('avery.chen@example.test');

    const jsonRes = await Routes.handlePublicRequest(
      new Request('https://eggers.dev/public/references'),
      apiEnv,
      assets,
    );
    expect(jsonRes?.status).toBe(200);
    const jsonBody = (await jsonRes?.json()) as {
      references: ReadonlyArray<globalThis.Record<string, unknown>>;
    };
    expect(jsonBody.references).toEqual([
      { id: 'ref-1', name: 'Avery Chen', title: 'Co-Founder', employer: 'Northstar Labs' },
    ]);

    const badOrigin = await Routes.handlePublicRequest(
      new Request('https://eggers.dev/public/references/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
        body: JSON.stringify({
          referenceId: 'ref-1',
          requesterName: 'Morgan',
          requesterEmail: 'morgan@example.test',
        }),
      }),
      apiEnv,
      assets,
    );
    expect(badOrigin?.status).toBe(403);

    const goodPost = await Routes.handlePublicRequest(
      new Request('https://eggers.dev/public/references/request', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://eggers.dev',
          'cf-connecting-ip': '203.0.113.55',
        },
        body: JSON.stringify({
          referenceId: 'ref-1',
          requesterName: 'Morgan',
          requesterEmail: 'morgan@example.test',
        }),
      }),
      apiEnv,
      assets,
    );
    expect(goodPost?.status).toBe(201);
  });
});
