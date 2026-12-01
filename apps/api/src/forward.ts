/**
 * The request that the API Worker sends to the Durable Object, from the
 * request that reached it, and the address of the visitor that the caller
 * vouches for. It runs in the Worker, so it uses only the Fetch API.
 *
 * `x-visitor-address` is the address that Cloudflare saw, never a value that
 * a browser sent. The public chat keys its limit for each visitor on it.
 *
 * - The routes of the API Worker pass `CF-Connecting-IP`.
 * - The `Internal` entrypoint passes the `x-visitor-address` of the web
 *   Worker, which read it from its own `CF-Connecting-IP`. Only a Worker of
 *   the account can call that entrypoint.
 *
 * With no address, the header goes.
 */
export function forwarded(request: Request, visitor: string | null): Request {
  const copy = new Request(request);
  if (visitor) {
    copy.headers.set('x-visitor-address', visitor);
  } else {
    copy.headers.delete('x-visitor-address');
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
