import type { PublicPage } from '@features/public-page/components/public-page-source';

/**
 * The two files that a crawler reads first: `robots.txt` and `sitemap.xml`.
 * The routes `apps/app/app/robots.txt+api.ts` and
 * `apps/app/app/sitemap.xml+api.ts` serve them, with the origin of
 * `site-origin.ts`.
 */

/**
 * The rules for each crawler: the public page is open, and the studio and
 * the example notes route are not. `/` stays open even when the owner hides
 * the page from search: a crawler that may not read the page never sees its
 * `noindex`, and may still list the bare address. `/studio` with no slash also covers each
 * address under it. The sitemap needs an absolute address, so it is left out
 * with no origin.
 */
export function robotsTxt(origin: string | null): string {
  const lines = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /studio',
    'Disallow: /notes',
    ...(origin ? ['', `Sitemap: ${origin}/sitemap.xml`] : []),
  ];
  return `${lines.join('\n')}\n`;
}

/** Text for an XML element. */
const xmlText = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

/**
 * The sitemap: the public page alone, with the time of the last profile
 * edit. With no profile, no origin, or "Show this page in search engines"
 * off, it lists no page, and it is still a valid sitemap.
 */
export function sitemapXml(page: PublicPage | null, origin: string | null): string {
  const entry =
    page?.search.showInSearch && origin
      ? `<url><loc>${xmlText(`${origin}/`)}</loc><lastmod>${xmlText(page.updatedAt)}</lastmod></url>`
      : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entry}</urlset>\n`;
}
