import * as Writing from '@/lib/public-page/writing-data';
import type { WritingSummary } from '@/lib/public-page/writing-data';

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

export function sitemapXml(
  profile: { readonly showInSearch: boolean; readonly updatedAt: string } | null,
  origin: string | null,
  posts: ReadonlyArray<WritingSummary> = [],
): string {
  const entries: string[] = [];
  const add = (path: string, updatedAt?: string) => {
    const modified = updatedAt ? `<lastmod>${xmlText(updatedAt)}</lastmod>` : '';
    entries.push(`<url><loc>${xmlText(`${origin}${path}`)}</loc>${modified}</url>`);
  };
  if (origin) {
    if (profile?.showInSearch) {
      add('/', profile.updatedAt);
    }
    const indexed = posts.filter((post) => post.showInSearch);
    if (indexed.length > 0) {
      add('/writing');
      for (const post of indexed) {
        add(Writing.articlePath(post.slug), post.updatedAt);
      }
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join('')}</urlset>\n`;
}
