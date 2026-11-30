import { publicBankFields } from '@repo/bank/contract/public';
import type { PublicBank } from '@repo/bank/contract/public';
import { publicProfileFields } from '@repo/profile/contract/checks';
import type { PublicProfile } from '@repo/profile/contract/checks';
import { matches } from '@repo/sync/contract/fields';

/**
 * The calls of the app's server to the API: the reads of the public profile,
 * the public bank and the status of the chat for the loader of the public
 * page, the question of a visitor, which the public chat route passes on,
 * and the owner's message to the Home chat, which the studio chat route
 * passes on.
 * With `ask-public-chat.ts` and `ask-studio-chat.ts`, which the browser
 * runs, this is the one place in the app that reaches the network outside
 * the sync engine. `oxlint.config.ts` names these files for that reason.
 */

/** How long the page waits for the API before it says that it is unavailable. */
const readTimeout = 3000;

/** How long one answer of the public chat may take, from the question to its last piece. */
const answerTimeout = 90_000;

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

/**
 * Whether the public chat answers: false with no model key, and false when
 * the API cannot say, so the page never shows a chat that cannot answer.
 */
export async function readChatStatus(request?: Request): Promise<boolean> {
  return (await readPublic(request, '/public/chat/status', 'connected')) === true;
}

/** A refusal of the chat route before the API answers, as the API words its own. */
const refused = (status: number, reason: string) =>
  Response.json({ reason }, { status, headers: { 'cache-control': 'no-store' } });

/** The most bytes of one question with its earlier turns. The API checks the fields themselves. */
const maxQuestionBytes = 64 * 1024;

/**
 * Passes a visitor's question on to the API, and streams the answer back as
 * it comes. It names the visitor by the address that Cloudflare gives, so
 * the API counts each visitor's questions; a visitor cannot set that header
 * themselves. It passes no other header of the visitor.
 */
export async function forwardQuestion(request: Request): Promise<Response> {
  const origin = apiOrigin();
  if (!origin) {
    return refused(503, 'The chat is not connected.');
  }
  const body = await request.text();
  if (new TextEncoder().encode(body).length > maxQuestionBytes) {
    return refused(413, 'The question is too long.');
  }
  const visitor = request.headers.get('cf-connecting-ip');
  try {
    const answer = await fetch(new URL('/public/chat', origin), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/x-ndjson',
        ...(visitor ? { 'x-visitor-address': visitor } : {}),
        ...devHeaders(request),
      },
      body,
      signal: AbortSignal.timeout(answerTimeout),
    });
    const retryAfter = answer.headers.get('retry-after');
    return new Response(answer.body, {
      status: answer.status,
      headers: {
        'content-type': answer.headers.get('content-type') ?? 'application/json',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex',
        ...(retryAfter ? { 'retry-after': retryAfter } : {}),
      },
    });
  } catch {
    return refused(503, 'The chat could not be reached. Try again in a minute.');
  }
}

/** The headers that name the owner to the API: the Access assertion, and the cookies of the studio. */
function ownerHeaders(request: Request): Record<string, string> {
  const assertion = request.headers.get('cf-access-jwt-assertion');
  const cookie = request.headers.get('cookie');
  return {
    ...(assertion ? { 'cf-access-jwt-assertion': assertion } : {}),
    ...(cookie ? { cookie } : {}),
    ...devHeaders(request),
  };
}

/**
 * Passes a message of the Home chat on to the API, as the owner who sent it:
 * the API reads the bank of the actor that these headers name, as it does
 * for each studio command. The answer is JSON.
 */
export async function forwardStudioMessage(request: Request): Promise<Response> {
  const origin = apiOrigin();
  if (!origin) {
    return refused(503, 'The studio chat is not connected.');
  }
  const body = await request.text();
  if (new TextEncoder().encode(body).length > maxQuestionBytes * 4) {
    return refused(413, 'The message is too long.');
  }
  try {
    const answer = await fetch(new URL('/studio/chat', origin), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ownerHeaders(request) },
      body,
      signal: AbortSignal.timeout(answerTimeout),
    });
    return new Response(answer.body, {
      status: answer.status,
      headers: {
        'content-type': answer.headers.get('content-type') ?? 'application/json',
        'cache-control': 'no-store',
      },
    });
  } catch {
    return refused(503, 'The studio chat could not be reached. Try again in a minute.');
  }
}
