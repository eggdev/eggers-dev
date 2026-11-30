import { afterEach, expect, test } from 'bun:test';

import { forwardQuestion, forwardStudioMessage } from '@/lib/public-page/read-public';
import { readPublicPage } from '@/lib/public-page/source';

const profile = {
  name: 'Robin Vale',
  headline: 'Backend engineer',
  pitch: 'I make payments boring.',
  email: '',
  phone: '',
  place: '',
  links: [],
  searchTitle: '',
  searchDescription: '',
  previewImage: '',
  showInSearch: true,
  updatedAt: '2026-11-21T12:00:00.000Z',
};

/** A stand-in API that answers each read with one body and status. */
function api(body: unknown, status = 200) {
  const server = Bun.serve({ port: 0, fetch: () => Response.json(body, { status }) });
  process.env.API_ORIGIN = server.url.origin;
  return server;
}

const started: Array<{ stop: (force?: boolean) => unknown }> = [];

afterEach(() => {
  for (const server of started.splice(0)) {
    server.stop(true);
  }
  delete process.env.API_ORIGIN;
});

/** The response that `readPublicPage` throws, or undefined when it returns. */
async function thrown(): Promise<Response | null> {
  try {
    await readPublicPage();
    return null;
  } catch (error) {
    return error instanceof Response ? error : null;
  }
}

test('the page shows the profile that the API returns, and nothing before the first edit', async () => {
  started.push(api({ profile }));
  expect(await readPublicPage()).toMatchObject({ name: 'Robin Vale', first: 'Robin' });
  started.push(api({ profile: null }));
  expect(await readPublicPage()).toBe(null);
});

test('an API that cannot be reached gives a plain 503 page with Retry-After, and no profile', async () => {
  process.env.API_ORIGIN = 'http://127.0.0.1:9';
  const response = await thrown();
  expect(response?.status).toBe(503);
  expect(response?.headers.get('retry-after')).toBe('30');
  expect(response?.headers.get('x-robots-tag')).toBe('noindex');
  expect(await response?.text()).toContain('This page is unavailable for the moment');
});

test('an API error or an answer that is not a public profile gives the 503 page too', async () => {
  started.push(api({ profile }, 500));
  const failed = await thrown();
  expect(failed?.status).toBe(503);
  started.push(api({ profile: { name: 'Robin Vale' } }));
  const misshapen = await thrown();
  expect(misshapen?.status).toBe(503);
});

/** A stand-in API that answers each path with its own body. */
function routes(bodies: Readonly<Record<string, unknown>>) {
  const server = Bun.serve({
    port: 0,
    fetch: (request) => {
      const body = bodies[new URL(request.url).pathname];
      return body === undefined ? new Response('', { status: 404 }) : Response.json(body);
    },
  });
  process.env.API_ORIGIN = server.url.origin;
  return server;
}

const bank = {
  roles: [
    {
      employer: 'Quillfeather Systems',
      title: 'Staff engineer',
      start: '2021-03',
      end: '',
      projects: [],
    },
  ],
  projects: [],
};

test('with the chat not connected, the page hides it and carries no bank', async () => {
  started.push(
    routes({
      '/public/profile': { profile },
      '/public/bank': { bank },
      '/public/chat/status': { connected: false },
    }),
  );
  const page = await readPublicPage();
  expect(page).toMatchObject({ name: 'Robin Vale', chat: false, questions: [] });
  expect(JSON.stringify(page)).not.toContain('Quillfeather');
});

test('with the chat connected, the page shows it with questions about the public bank', async () => {
  started.push(
    routes({
      '/public/profile': { profile },
      '/public/bank': { bank },
      '/public/chat/status': { connected: true },
    }),
  );
  expect(await readPublicPage()).toMatchObject({
    chat: true,
    questions: ['What did Robin do at Quillfeather Systems?', 'How can I reach Robin?'],
  });
});

test('a chat status that cannot be read hides the chat, and the page still shows', async () => {
  started.push(routes({ '/public/profile': { profile } }));
  expect(await readPublicPage()).toMatchObject({ name: 'Robin Vale', chat: false });
});

test('a question passes on to the API with the Cloudflare address of the visitor, and the answer streams back', async () => {
  const seen: Array<{ visitor: string | null; body: string }> = [];
  const server = Bun.serve({
    port: 0,
    fetch: async (request) => {
      seen.push({ visitor: request.headers.get('x-visitor-address'), body: await request.text() });
      return new Response('{"type":"text","text":"Hi"}\n{"type":"done","known":true}\n', {
        headers: { 'content-type': 'application/x-ndjson; charset=utf-8' },
      });
    },
  });
  started.push(server);
  process.env.API_ORIGIN = server.url.origin;
  const answer = await forwardQuestion(
    new Request('http://page.test/public/chat', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '203.0.113.7', 'x-visitor-address': 'spoofed' },
      body: '{"question":"Hi?","turns":[]}',
    }),
  );
  expect(answer.status).toBe(200);
  expect(answer.headers.get('content-type')).toBe('application/x-ndjson; charset=utf-8');
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(await answer.text()).toContain('"done"');
  expect(seen).toEqual([{ visitor: '203.0.113.7', body: '{"question":"Hi?","turns":[]}' }]);
});

/** Asks the chat route with an empty body. */
const ask = () =>
  forwardQuestion(new Request('http://page.test/public/chat', { method: 'POST', body: '{}' }));

test('a question passes on the refusal of the API with its Retry-After, and an unreachable API is a 503', async () => {
  const server = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json({ reason: 'Slow down.' }, { status: 429, headers: { 'retry-after': '120' } }),
  });
  started.push(server);
  process.env.API_ORIGIN = server.url.origin;
  const limited = await ask();
  expect(limited.status).toBe(429);
  expect(limited.headers.get('retry-after')).toBe('120');
  expect(await limited.json()).toEqual({ reason: 'Slow down.' });
  process.env.API_ORIGIN = 'http://127.0.0.1:9';
  const unreachable = await ask();
  expect(unreachable.status).toBe(503);
  const huge = await forwardQuestion(
    new Request('http://page.test/public/chat', { method: 'POST', body: 'x'.repeat(70_000) }),
  );
  expect(huge.status).toBe(413);
});

test('no file of the public page imports a sample module, so no canned answer can ship', async () => {
  const root = new URL('../../../../', import.meta.url).pathname;
  const files = [
    ...new Bun.Glob('features/public-page/**/*.{ts,tsx}').scanSync(root),
    ...new Bun.Glob('apps/app/lib/public-page/**/*.{ts,tsx}').scanSync(root),
    ...new Bun.Glob('apps/app/app/{index+ssr.tsx,public/**/*.ts}').scanSync(root),
  ];
  expect(files.length).toBeGreaterThan(10);
  const importing = await Promise.all(
    files.map(async (file) => {
      const text = await Bun.file(`${root}${file}`).text();
      return text.includes('lib/sample') ? file : '';
    }),
  );
  expect(importing.filter((file) => file !== '' && !file.endsWith('source.test.ts'))).toEqual([]);
});

test("a message of the Home chat passes on to the API with the owner's Access assertion and cookies", async () => {
  const seen: Array<{ assertion: string | null; cookie: string | null; path: string }> = [];
  const server = Bun.serve({
    port: 0,
    fetch: (request) => {
      seen.push({
        assertion: request.headers.get('cf-access-jwt-assertion'),
        cookie: request.headers.get('cookie'),
        path: new URL(request.url).pathname,
      });
      return Response.json({ reply: 'Hello.', add: [], correct: [] });
    },
  });
  started.push(server);
  process.env.API_ORIGIN = server.url.origin;
  const answer = await forwardStudioMessage(
    new Request('http://page.test/studio-chat', {
      method: 'POST',
      headers: { 'cf-access-jwt-assertion': 'jwt', cookie: 'CF_Authorization=jwt' },
      body: '{"message":"Hi","turns":[],"jobs":[]}',
    }),
  );
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ reply: 'Hello.', add: [], correct: [] });
  expect(seen).toEqual([
    { assertion: 'jwt', cookie: 'CF_Authorization=jwt', path: '/studio/chat' },
  ]);
});
