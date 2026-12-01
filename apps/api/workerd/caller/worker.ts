/**
 * The caller of the tests on the real runtime. A path under `/internal/`
 * goes through the `Internal` entrypoint, as the server render of the public
 * page sends it, with `x-visitor-address` from `x-test-visitor`. Each other
 * request, the sync socket included, goes to the routes of the API Worker,
 * as Cloudflare sends a request of eggers.dev, with `CF-Connecting-IP` from
 * `x-test-visitor`.
 */
type Env = { readonly API: Fetcher; readonly ROUTES: Fetcher };

const prefix = '/internal';

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const visitor = request.headers.get('x-test-visitor');
    const copy = new Request(request);
    copy.headers.delete('x-test-visitor');
    if (!url.pathname.startsWith(`${prefix}/`)) {
      if (visitor) {
        copy.headers.set('cf-connecting-ip', visitor);
      }
      return env.ROUTES.fetch(copy);
    }
    url.pathname = url.pathname.slice(prefix.length);
    if (visitor) {
      copy.headers.set('x-visitor-address', visitor);
    }
    return env.API.fetch(new Request(url, copy));
  },
} satisfies ExportedHandler<Env>;
