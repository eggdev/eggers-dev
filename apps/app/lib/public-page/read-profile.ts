import { publicProfileFields } from '@repo/profile/contract/checks';
import type { PublicProfile } from '@repo/profile/contract/checks';
import { matches } from '@repo/sync/contract/fields';

/**
 * The read of the public profile, from the API, for the loader of the public
 * page. Only the loader calls it, on the server, so it is the one place in
 * the app that reaches the network outside the sync engine. `oxlint.config.ts`
 * names this file for that reason.
 */

/** How long the page waits for the API before it says that it is unavailable. */
const readTimeout = 3000;

/**
 * The origin of the API. A deploy sets `API_ORIGIN`. The dev command sets
 * `DEV_API_URL` for the dev server, so local development needs neither.
 */
function apiOrigin(): string | undefined {
  return process.env.API_ORIGIN ?? process.env.DEV_API_URL;
}

/** The value of one cookie of a request. */
function cookieOf(request: Request | undefined, name: string): string | undefined {
  const pair = (request?.headers.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return pair === undefined ? undefined : decodeURIComponent(pair.slice(name.length + 1));
}

/**
 * In development, the organization that the visitor's browser names with the
 * cookie of the development identity, so a journey reads the profile of its
 * own run. A production build sends nothing: the API knows the one owner.
 */
function devHeaders(request: Request | undefined): Record<string, string> {
  const organization = import.meta.env.DEV ? cookieOf(request, 'dev-organization-id') : undefined;
  return organization ? { 'x-dev-organization-id': organization } : {};
}

/** What the read found: the public profile, null before the first edit, or `unavailable`. */
export type ProfileRead = PublicProfile | null | 'unavailable';

/**
 * Reads the public profile for one request. A missing origin, a network
 * failure, a slow API, a status other than 200 or an answer that is not a
 * public profile each read as `unavailable`, so the page never shows stale or
 * invented data.
 */
export async function readProfile(request?: Request): Promise<ProfileRead> {
  const origin = apiOrigin();
  if (!origin) {
    return 'unavailable';
  }
  try {
    const response = await fetch(new URL('/public/profile', origin), {
      headers: { accept: 'application/json', ...devHeaders(request) },
      signal: AbortSignal.timeout(readTimeout),
    });
    if (!response.ok) {
      return 'unavailable';
    }
    const body: unknown = await response.json();
    const profile: unknown =
      typeof body === 'object' && body !== null ? Reflect.get(body, 'profile') : undefined;
    if (profile === null) {
      return null;
    }
    return matches(publicProfileFields, profile) ? profile : 'unavailable';
  } catch {
    return 'unavailable';
  }
}
