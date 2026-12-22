import { describe, expect, test } from 'bun:test';

import * as PublicPageHtml from '@features/public-page/model/public-page-html';
import type { PublicPage } from '@features/public-page/model/public-page-source';

import * as Crawl from '@/lib/public-page/crawl';
import * as Seo from '@/lib/public-page/seo';
import { originOf } from '@/lib/public-page/site-origin';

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
  questions: ['What did Ada do on Analytical Engine?'],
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

  test('renders profile, contact links, resume PDF link, and chat mount', () => {
    const html = PublicPageHtml.renderPublicPageBodyHtml(samplePage);
    expect(html).toContain('Ada Lovelace');
    expect(html).toContain('mailto:ada@example.com');
    expect(html).toContain('/resume.pdf');
    expect(html).toContain('id="public-chat-root"');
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

    const sitemap = Crawl.sitemapXml(samplePage, 'https://eggers.dev');
    expect(sitemap).toContain('<loc>https://eggers.dev/</loc>');
    expect(sitemap).toContain('<lastmod>2026-12-01T00:00:00.000Z</lastmod>');

    const hidden = Crawl.sitemapXml(
      { ...samplePage, search: { ...samplePage.search, showInSearch: false } },
      'https://eggers.dev',
    );
    expect(hidden).not.toContain('<url>');

    const req = new Request('http://internal/path', {
      headers: { 'x-forwarded-host': 'eggers.dev', 'x-forwarded-proto': 'https' },
    });
    expect(originOf(req)).toBe('https://eggers.dev');
  });
});
