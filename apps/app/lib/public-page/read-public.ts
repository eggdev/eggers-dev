import { publicBankFields } from '@repo/bank/contract/public';
import type { PublicBank } from '@repo/bank/contract/public';
import { publicProfileFields } from '@repo/profile/contract/checks';
import type { PublicProfile } from '@repo/profile/contract/checks';
import { matches } from '@repo/sync/contract/fields';

/**
 * The reads of the public profile and the public bank, from the API, for the
 * loader of the public page. Only the loader calls them, on the server, so
 * this is the one place in the app that reaches the network outside the sync
 * engine. `oxlint.config.ts` names this file for that reason.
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

/**
 * The body of one public route of the API, under its key, or `unavailable`.
 * A missing origin, a network failure, a slow API or a status other than 200
 * each read as `unavailable`.
 */
async function readPublic(
  request: Request | undefined,
  path: string,
  key: string,
): Promise<unknown> {
  const origin = apiOrigin();
  if (!origin) {
    return 'unavailable';
  }
  try {
    const response = await fetch(new URL(path, origin), {
      headers: { accept: 'application/json', ...devHeaders(request) },
      signal: AbortSignal.timeout(readTimeout),
    });
    if (!response.ok) {
      return 'unavailable';
    }
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null ? Reflect.get(body, key) : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/** What the read found: the public profile, null before the first edit, or `unavailable`. */
export type ProfileRead = PublicProfile | null | 'unavailable';

/**
 * Reads the public profile for one request. An answer that is not a public
 * profile reads as `unavailable` too, so the page never shows stale or
 * invented data.
 */
export async function readProfile(request?: Request): Promise<ProfileRead> {
  const profile = await readPublic(request, '/public/profile', 'profile');
  if (profile === null) {
    return null;
  }
  return matches(publicProfileFields, profile) ? profile : 'unavailable';
}

/**
 * Reads the public bank for one request: only what the owner did not mark
 * "Private", as the API decides it. An answer that is not a public bank
 * reads as `unavailable`.
 */
export async function readBank(request?: Request): Promise<PublicBank | 'unavailable'> {
  const bank = await readPublic(request, '/public/bank', 'bank');
  return matches(publicBankFields, bank) ? bank : 'unavailable';
}
