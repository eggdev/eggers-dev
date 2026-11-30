import { publicBankFields } from '@repo/bank/contract/public';
import type { PublicBank } from '@repo/bank/contract/public';
import { publicProfileFields } from '@repo/profile/contract/checks';
import type { PublicProfile } from '@repo/profile/contract/checks';
import { matches } from '@repo/sync/contract/fields';

import { siteOrigin } from '@/lib/public-page/site-origin';

/**
 * The calls of the public page to the API, on the server: the reads of the
 * public profile, the public bank and the status of the public chat for the
 * loader, and the question of a visitor, which the chat route passes on.
 * With `ask-public-chat.ts`, which the browser runs, this is the one place in
 * the app that reaches the network outside the sync engine.
 * `oxlint.config.ts` names both files for that reason.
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
 * The body of a request as text, or null past the limit. A declared
 * length past it is refused before a byte is read, and a body with none is
 * read only up to the limit.
 */
function boundedBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > maxQuestionBytes) {
    return Promise.resolve(null);
  }
  if (!request.body) {
    return Promise.resolve('');
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const next = async (text: string, total: number): Promise<string | null> => {
    const { value, done } = await reader.read();
    if (done) {
      return text + decoder.decode();
    }
    if (total + value.byteLength > maxQuestionBytes) {
      await reader.cancel();
      return null;
    }
    return next(text + decoder.decode(value, { stream: true }), total + value.byteLength);
  };
  return next('', 0);
}

/** Why the chat route refuses a request before it reads the body, or undefined to go on. */
function requestProblem(request: Request): Response | undefined {
  const site = siteOrigin(request);
  if (!site || request.headers.get('origin') !== site) {
    return refused(403, 'The chat answers only its own page.');
  }
  if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) {
    return refused(415, 'Send the question as JSON.');
  }
  return undefined;
}

/**
 * Passes a visitor's question on to the API, and streams the answer back as
 * it comes. It answers only a request from its own page, as JSON. It names
 * the visitor by the address that Cloudflare gives, never by a header that
 * the visitor sent, so the API counts each visitor's questions. It passes no
 * other header of the visitor.
 */
export async function forwardQuestion(request: Request): Promise<Response> {
  const origin = apiOrigin();
  if (!origin) {
    return refused(503, 'The chat is not connected.');
  }
  const problem = requestProblem(request);
  if (problem) {
    return problem;
  }
  const body = await boundedBody(request);
  if (body === null) {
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
