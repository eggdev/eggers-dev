/**
 * The request that the API Worker sends to the container, from the request
 * that reached it. It runs in the Worker, so it uses only the Fetch API.
 *
 * - `cf-container-target-port` goes: the Container class reads it to pick the
 *   port of the container, so a client may not send it.
 * - `x-visitor-address` is the address that Cloudflare saw, from
 *   `CF-Connecting-IP`, never a value that the client sent. The public chat
 *   keys its limit for each visitor on it. A request from the web Worker to
 *   `api.eggers.dev` stays in the zone, so Cloudflare keeps the visitor's
 *   address there too. With no `CF-Connecting-IP`, the header goes.
 */
export function forwarded(request: Request): Request {
  const copy = new Request(request);
  copy.headers.delete('cf-container-target-port');
  const address = request.headers.get('cf-connecting-ip');
  if (address) {
    copy.headers.set('x-visitor-address', address);
  } else {
    copy.headers.delete('x-visitor-address');
  }
  return copy;
}
