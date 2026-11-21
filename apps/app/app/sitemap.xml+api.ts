import { sitemapXml } from '@/lib/public-page/crawl';
import { siteOrigin } from '@/lib/public-page/site-origin';
import { readPublicPage } from '@/lib/public-page/source';

/**
 * `/sitemap.xml`: the public page, once the profile has a name. It reads the
 * profile for each request, as the page does. A failed read throws the 503
 * page of `readPublicPage`, with `Retry-After`, so a crawler comes back.
 */
export async function GET(request: Request) {
  const page = await readPublicPage(request);
  return new Response(sitemapXml(page, siteOrigin(request)), {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'no-cache' },
  });
}
