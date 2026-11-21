import { expect, test } from 'bun:test';

import type { PublicPage } from '@features/public-page/components/public-page-source';

import { robotsTxt, sitemapXml } from '@/lib/public-page/crawl';

const page: PublicPage = {
  name: 'Robin Vale',
  first: 'Robin',
  headline: '',
  pitch: '',
  contact: {},
  questions: [],
  projects: [],
  updatedAt: '2026-11-21T12:00:00.000Z',
  search: { title: '', description: '', previewImage: '', showInSearch: true },
};
const origin = 'https://robin.example.com';

test('robots.txt opens the public page, closes the studio and the notes, and names the sitemap', () => {
  const lines = robotsTxt(origin).split('\n');
  expect(lines).toContain('Allow: /');
  expect(lines).toContain('Disallow: /studio');
  expect(lines).toContain('Disallow: /notes');
  expect(lines).toContain('Sitemap: https://robin.example.com/sitemap.xml');
  expect(robotsTxt(null)).not.toContain('Sitemap');
});

test('the sitemap lists the public page with the time of the last edit', () => {
  expect(sitemapXml(page, origin)).toContain(
    '<url><loc>https://robin.example.com/</loc><lastmod>2026-11-21T12:00:00.000Z</lastmod></url>',
  );
});

test('with no profile the sitemap is valid and lists no page', () => {
  const empty = sitemapXml(null, origin);
  expect(empty).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
  expect(empty).not.toContain('<url>');
});

test('with "Show this page in search engines" off the sitemap lists no page, and robots.txt still opens /', () => {
  const hidden = { ...page, search: { ...page.search, showInSearch: false } };
  expect(sitemapXml(hidden, origin)).not.toContain('<url>');
  // A crawler that may not read the page never sees its noindex, so robots.txt stays open.
  expect(robotsTxt(origin).split('\n')).toContain('Allow: /');
  expect(robotsTxt(origin).split('\n')).not.toContain('Disallow: /');
});
