import { robotsTxt } from '@/lib/public-page/crawl';
import { siteOrigin } from '@/lib/public-page/site-origin';

/** `/robots.txt`: the public page is open to crawlers, and the studio is not. */
export function GET(request: Request) {
  return new Response(robotsTxt(siteOrigin(request)), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache' },
  });
}
