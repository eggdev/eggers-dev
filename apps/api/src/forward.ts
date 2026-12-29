/** Headers vouched for exclusively by the web Worker over the `Internal` service binding. */
const trustedVisitorHeaders = [
  'x-owner-cookie',
  'x-visitor-location',
  'x-visitor-org',
  'x-visitor-source',
] as const;

export type ForwardOptions = {
  /** Only true for the `Internal` service binding; external requests strip client-spoofed headers. */
  readonly preserveVisitorContext?: boolean;
};

/**
 * The request that the API Worker sends to the Durable Object, from the
 * request that reached it, and the address of the visitor that the caller
 * vouches for. It runs in the Worker, so it uses only the Fetch API.
 *
 * `x-visitor-address` is the address that Cloudflare saw, never a value that
 * a browser sent. The public chat keys its limit for each visitor on it.
 *
 * - The routes of the API Worker pass `CF-Connecting-IP` and strip any
 *   client-sent `x-owner-cookie`, `x-visitor-location`, `x-visitor-org`, or
 *   `x-visitor-source` headers.
 * - The `Internal` entrypoint passes the `x-visitor-address` and visitor
 *   context headers of the web Worker, which read them from `CF-Connecting-IP`,
 *   `request.cf`, `Cookie`, and `Referer`. Only a Worker of the account can
 *   call that entrypoint.
 *
 * With no address, the header goes.
 */
export function forwarded(
  request: Request,
  visitor: string | null,
  options: ForwardOptions = {},
): Request {
  const copy = new Request(request);
  if (visitor) {
    copy.headers.set('x-visitor-address', visitor);
  } else {
    copy.headers.delete('x-visitor-address');
  }
  if (!options.preserveVisitorContext) {
    for (const header of trustedVisitorHeaders) {
      copy.headers.delete(header);
    }
  }
  return copy;
}

/**
 * Whether the service binding of the web Worker may reach the path of `url`:
 * only the public routes, which need no actor. The URL parser has already
 * resolved each `..`, so `/public/../studio` is `/studio` here.
 */
export function isPublicPath(url: string): boolean {
  return new URL(url).pathname.startsWith('/public/');
}
