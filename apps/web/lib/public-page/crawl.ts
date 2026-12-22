import type { PublicPage } from '@features/public-page/model/public-page-source';

export function robotsTxt(origin: string | null): string {
  const lines = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /studio',
    ...(origin ? ['', `Sitemap: ${origin}/sitemap.xml`] : []),
  ];
  return `${lines.join('\n')}\n`;
}

const xmlEntities: Readonly<globalThis.Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

const xmlText = (text: string) => text.replaceAll(/[&<>"']/gu, (ch) => xmlEntities[ch] ?? ch);

export function sitemapXml(page: PublicPage | null, origin: string | null): string {
  const entry =
    page?.search.showInSearch && origin
      ? `<url><loc>${xmlText(`${origin}/`)}</loc><lastmod>${xmlText(page.updatedAt)}</lastmod></url>`
      : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entry}</urlset>\n`;
}
