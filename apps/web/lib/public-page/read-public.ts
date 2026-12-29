import * as BankPublic from '@repo/bank/contract/public';
import * as JobsPublicResume from '@repo/jobs/contract/public-resume';
import * as ProfileChecks from '@repo/profile/contract/checks';
import * as PublicReferences from '@repo/references/contract/public-references';
import * as Fields from '@repo/sync/contract/fields';

import * as SiteOrigin from '@/lib/public-page/site-origin';

const readTimeout = 10_000;
const retryAfter = 500;
const passingStatuses = new Set([502, 503, 504]);
const answerTimeout = 90_000;

export type ApiEnv = {
  readonly API?: {
    readonly fetch: (request: Request | string | URL, init?: RequestInit) => Promise<Response>;
  };
  readonly DEV_API_URL?: string;
  readonly SITE_ORIGIN?: string;
  readonly DEV?: boolean;
};

type ApiCall = (path: string, init: RequestInit) => Promise<Response>;

function apiCall(env: ApiEnv): ApiCall | undefined {
  const binding = env.API;
  if (binding) {
    return (path, init) => binding.fetch(new URL(path, 'http://api'), init);
  }
  const envDev = typeof process === 'undefined' ? undefined : process.env['DEV_API_URL'];
  const dev = env.DEV_API_URL ?? envDev;
  if (dev) {
    return (path, init) => globalThis.fetch(new URL(path, dev), init);
  }
  return undefined;
}

function cookieOf(request: Request | undefined, name: string): string | undefined {
  const pair = (request?.headers.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return pair === undefined ? undefined : decodeURIComponent(pair.slice(name.length + 1));
}

function devHeaders(request: Request | undefined, env: ApiEnv): globalThis.Record<string, string> {
  const organization = env.DEV ? cookieOf(request, 'dev-organization-id') : undefined;
  return organization ? { 'x-dev-organization-id': organization } : {};
}

async function answerOf(
  call: ApiCall,
  path: string,
  request: Request | undefined,
  env: ApiEnv,
): Promise<Response | 'retry' | null> {
  try {
    const response = await call(path, {
      headers: { accept: 'application/json', ...devHeaders(request, env) },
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

async function readPublic(
  env: ApiEnv,
  request: Request | undefined,
  path: string,
  key: string,
): Promise<unknown> {
  const call = apiCall(env);
  if (!call) {
    return 'unavailable';
  }
  let answer = await answerOf(call, path, request, env);
  if (answer === 'retry') {
    await new Promise((resolve) => {
      setTimeout(resolve, retryAfter);
    });
    answer = await answerOf(call, path, request, env);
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

export type ProfileRead = ProfileChecks.PublicProfile | null | 'unavailable';

export async function readProfile(env: ApiEnv, request?: Request): Promise<ProfileRead> {
  const profile = await readPublic(env, request, '/public/profile', 'profile');
  if (profile === null) {
    return null;
  }
  return Fields.matches(ProfileChecks.publicProfileFields, profile) ? profile : 'unavailable';
}

export async function readBank(
  env: ApiEnv,
  request?: Request,
): Promise<BankPublic.PublicBank | 'unavailable'> {
  const bank = await readPublic(env, request, '/public/bank', 'bank');
  return Fields.matches(BankPublic.publicBankFields, bank) ? bank : 'unavailable';
}

export async function readPublicResume(
  env: ApiEnv,
  request?: Request,
): Promise<JobsPublicResume.PublicResume | null | 'unavailable'> {
  const resume = await readPublic(env, request, '/public/resume', 'resume');
  if (resume === null) {
    return null;
  }
  return Fields.matches(JobsPublicResume.publicResumeFields, resume) ? resume : 'unavailable';
}

export async function readChatStatus(env: ApiEnv, request?: Request): Promise<boolean> {
  return (await readPublic(env, request, '/public/chat/status', 'connected')) === true;
}

const publicReferencesListField = Fields.list(Fields.shape(PublicReferences.publicReferenceFields));

export async function readPublicReferences(
  env: ApiEnv,
  request?: Request,
): Promise<ReadonlyArray<PublicReferences.PublicReference> | 'unavailable'> {
  const list = await readPublic(env, request, '/public/references', 'references');
  if (list === 'unavailable') {
    return 'unavailable';
  }
  const wrapped = { references: list };
  return Fields.matches({ references: publicReferencesListField }, wrapped)
    ? wrapped.references.map((ref) => PublicReferences.publicReferenceOf(ref))
    : 'unavailable';
}

const refused = (status: number, reason: string) =>
  Response.json({ reason }, { status, headers: { 'cache-control': 'no-store' } });

const maxQuestionBytes = 64 * 1024;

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

function requestProblem(request: Request, env: ApiEnv): Response | undefined {
  const site = SiteOrigin.siteOrigin(request, env.SITE_ORIGIN);
  if (!site || request.headers.get('origin') !== site) {
    return refused(403, 'The chat answers only its own page.');
  }
  if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) {
    return refused(415, 'Send the question as JSON.');
  }
  return undefined;
}

export async function forwardQuestion(env: ApiEnv, request: Request): Promise<Response> {
  const call = apiCall(env);
  if (!call) {
    return refused(503, 'The chat is not connected.');
  }
  const problem = requestProblem(request, env);
  if (problem) {
    return problem;
  }
  const body = await boundedBody(request);
  if (body === null) {
    return refused(413, 'The question is too long.');
  }
  const visitor = request.headers.get('cf-connecting-ip');
  try {
    const answer = await call('/public/chat', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/x-ndjson',
        ...(visitor ? { 'x-visitor-address': visitor } : {}),
        ...devHeaders(request, env),
      },
      body,
      signal: AbortSignal.timeout(answerTimeout),
    });
    const wait = answer.headers.get('retry-after');
    return new Response(answer.body, {
      status: answer.status,
      headers: {
        'content-type': answer.headers.get('content-type') ?? 'application/json',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex',
        ...(wait ? { 'retry-after': wait } : {}),
      },
    });
  } catch {
    return refused(503, 'The chat could not be reached. Try again in a minute.');
  }
}

export async function forwardIntroRequest(env: ApiEnv, request: Request): Promise<Response> {
  const call = apiCall(env);
  if (!call) {
    return refused(503, 'Introduction requests are unavailable right now. Try again in a minute.');
  }
  const site = SiteOrigin.siteOrigin(request, env.SITE_ORIGIN);
  if (!site || request.headers.get('origin') !== site) {
    return refused(403, 'Introduction requests are accepted only from this page.');
  }
  if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) {
    return refused(415, 'Send the introduction request as JSON.');
  }
  const body = await boundedBody(request);
  if (body === null) {
    return refused(413, 'The request is too long. Shorten your note and try again.');
  }
  const visitor = request.headers.get('cf-connecting-ip');
  try {
    const answer = await call('/public/references/request', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(visitor ? { 'x-visitor-address': visitor } : {}),
        ...devHeaders(request, env),
      },
      body,
      signal: AbortSignal.timeout(readTimeout),
    });
    const wait = answer.headers.get('retry-after');
    return new Response(answer.body, {
      status: answer.status,
      headers: {
        'content-type': answer.headers.get('content-type') ?? 'application/json',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex',
        ...(wait ? { 'retry-after': wait } : {}),
      },
    });
  } catch {
    return refused(503, 'The request could not be sent. Try again in a minute.');
  }
}
