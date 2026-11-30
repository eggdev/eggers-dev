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

/**
 * How long the page waits for one answer of the API. A deployed API sleeps
 * when no one uses it, and its first answer after a wake takes a few seconds:
 * the container starts, Bun starts, and the API connects to Postgres and
 * checks its migrations. So the first visitor after a sleep still gets the
 * page.
 */
const readTimeout = 10_000;

/** How long the page waits before it asks once more, after a failed answer that came fast. */
const retryAfter = 500;

/** The statuses of a gateway or a server that is still starting. One more try may get an answer. */
const passingStatuses = new Set([502, 503, 504]);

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
 * One answer of the API, or `retry` when one more try may get one: a network
 * failure, or a 502, 503 or 504. A timeout is final, so a hung API costs one
 * wait. Any other status is final too.
 */
async function answerOf(
  url: URL,
  request: Request | undefined,
): Promise<Response | 'retry' | null> {
  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json', ...devHeaders(request) },
      signal: AbortSignal.timeout(readTimeout),
    });
    if (passingStatuses.has(response.status)) {
      return 'retry';
    }
    return response.ok ? response : null;
  } catch (error) {
    return error instanceof DOMException && error.name === 'TimeoutError' ? null : 'retry';
  }
}

/**
 * The body of one public route of the API, under its key, or `unavailable`.
 * A failed answer that may pass gets one more try, after half a second. A
 * missing origin, an API that is down, a slow API or another status each read
 * as `unavailable`.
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
  const url = new URL(path, origin);
  let answer = await answerOf(url, request);
  if (answer === 'retry') {
    // The server render runs in a Worker too, so this waits with a timer, not with Bun.
    await new Promise((resolve) => {
      setTimeout(resolve, retryAfter);
    });
    answer = await answerOf(url, request);
  }
  if (answer === null || answer === 'retry') {
    return 'unavailable';
  }
  try {
    const body: unknown = await answer.json();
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
