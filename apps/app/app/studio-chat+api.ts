import { forwardStudioMessage } from '@/lib/public-page/read-public';

/**
 * `POST /studio-chat`: the Home chat. The app's server passes the owner's
 * message on to the API, as the owner. Cloudflare Access guards it with the
 * studio: a route of the SPA folder `studio+spa` cannot hold an API route, so
 * it sits beside it. See docs/contributing/architecture/owner-adds-work.md.
 */
export function POST(request: Request) {
  return forwardStudioMessage(request);
}
