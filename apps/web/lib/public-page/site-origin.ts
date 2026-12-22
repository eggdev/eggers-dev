/**
 * The origin of the web app, such as `https://eggers.dev`, for each absolute
 * address that the public page, `robots.txt` and `sitemap.xml` send.
 */

const hostShape =
  /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*|\[[\da-f:.]+\])(?::\d{1,5})?$/iu;

function firstValue(value: string | null): string | undefined {
  return value?.split(',')[0]?.trim() || undefined;
}

function originOfSetting(setting: string): string {
  const url = URL.canParse(setting) ? new URL(setting) : undefined;
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
    throw new Error('SITE_ORIGIN must be an http or https address, such as https://example.com.');
  }
  return url.origin;
}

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

export function siteOrigin(request: Request | undefined, configured?: string): string | null {
  const envOrigin = typeof process === 'undefined' ? undefined : process.env['SITE_ORIGIN'];
  return originOf(request, configured ?? envOrigin);
}
