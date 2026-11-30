/**
 * The origin of the web app, such as `https://example.com`, for each absolute
 * address that the public page, `robots.txt` and `sitemap.xml` send. Only
 * server code calls it: the loader of the page and the two text routes.
 */

/** A host name or an IPv6 address in brackets, with an optional port. */
const hostShape =
  /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*|\[[\da-f:.]+\])(?::\d{1,5})?$/iu;

/** The first value of a header that a chain of proxies may have appended to. */
function firstValue(value: string | null): string | undefined {
  return value?.split(',')[0]?.trim() || undefined;
}

/**
 * The origin from a value of `SITE_ORIGIN`. A value that is not an http or
 * https address throws, so a wrong deploy setting fails on the first request
 * and never sends a wrong address.
 */
function originOfSetting(setting: string): string {
  const url = URL.canParse(setting) ? new URL(setting) : undefined;
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
    throw new Error(`SITE_ORIGIN must be an http or https address, such as https://example.com.`);
  }
  return url.origin;
}

/**
 * The origin that a visitor used. `setting` wins when it is set. Otherwise
 * the origin comes from the request: `X-Forwarded-Host` and
 * `X-Forwarded-Proto` when a proxy set them, then `Host` and the address of
 * the request. A forwarded value that is not a host or a scheme is ignored.
 * Null when there is neither a setting nor a request.
 */
export function originOf(request?: Request, setting?: string): string | null {
  if (setting) {
    return originOfSetting(setting);
  }
  if (!request) {
    return null;
  }
  const url = new URL(request.url);
  const forwardedHost = firstValue(request.headers.get('x-forwarded-host'));
  const forwardedProto = firstValue(request.headers.get('x-forwarded-proto'))?.toLowerCase();
  const host = [forwardedHost, request.headers.get('host') ?? undefined, url.host].find(
    (value) => value !== undefined && hostShape.test(value),
  );
  const proto =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : url.protocol.slice(0, -1);
  return `${proto}://${(host ?? url.host).toLowerCase()}`;
}

/** The origin of the site for one request. A deploy may set `SITE_ORIGIN` to fix it. */
export function siteOrigin(request: Request | undefined): string | null {
  return originOf(request, process.env.SITE_ORIGIN);
}
