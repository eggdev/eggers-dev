import { afterEach, expect, test } from 'bun:test';

import { forwardQuestion, readChatStatus } from '@/lib/public-page/read-public';

/** The headers of a question from the page itself. */
const ownPage = { origin: 'http://page.test', 'content-type': 'application/json' };

const started: Array<{ stop: (force?: boolean) => unknown }> = [];

afterEach(() => {
  for (const server of started.splice(0)) {
    server.stop(true);
  }
  delete process.env.DEV_API_URL;
});

test('the chat status reads true or false from the API, and false when the API cannot say', async () => {
  const server = Bun.serve({ port: 0, fetch: () => Response.json({ connected: true }) });
  started.push(server);
  process.env.DEV_API_URL = server.url.origin;
  expect(await readChatStatus()).toBe(true);
  process.env.DEV_API_URL = 'http://127.0.0.1:9';
  expect(await readChatStatus()).toBe(false);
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
  process.env.DEV_API_URL = server.url.origin;
  const answer = await forwardQuestion(
    new Request('http://page.test/public/chat', {
      method: 'POST',
      headers: {
        ...ownPage,
        'cf-connecting-ip': '203.0.113.7',
        'x-visitor-address': 'spoofed',
      },
      body: '{"question":"Hi?","turns":[]}',
    }),
  );
  expect(answer.status).toBe(200);
  expect(answer.headers.get('content-type')).toBe('application/x-ndjson; charset=utf-8');
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(await answer.text()).toContain('"done"');
  expect(seen).toEqual([{ visitor: '203.0.113.7', body: '{"question":"Hi?","turns":[]}' }]);
});

/** Asks the chat route from its own page, with a body. */
const ask = (body: BodyInit = '{}', headers: Record<string, string> = ownPage) =>
  forwardQuestion(
    new Request('http://page.test/public/chat', {
      method: 'POST',
      headers,
      body,
      duplex: 'half',
    } as RequestInit),
  );

test('a question passes on the refusal of the API with its Retry-After, and an unreachable API is a 503', async () => {
  const server = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json({ reason: 'Slow down.' }, { status: 429, headers: { 'retry-after': '120' } }),
  });
  started.push(server);
  process.env.DEV_API_URL = server.url.origin;
  const limited = await ask();
  expect(limited.status).toBe(429);
  expect(limited.headers.get('retry-after')).toBe('120');
  expect(await limited.json()).toEqual({ reason: 'Slow down.' });
  process.env.DEV_API_URL = 'http://127.0.0.1:9';
  const unreachable = await ask();
  expect(unreachable.status).toBe(503);
});

test('the chat route answers only its own page, as JSON, and a body past 64 KB is refused without reading it all', async () => {
  process.env.DEV_API_URL = 'http://127.0.0.1:9';
  const other = await ask('{}', { ...ownPage, origin: 'https://elsewhere.example' });
  expect(other.status).toBe(403);
  const noOrigin = await ask('{}', { 'content-type': 'application/json' });
  expect(noOrigin.status).toBe(403);
  const form = await ask('question=hi', { ...ownPage, 'content-type': 'text/plain' });
  expect(form.status).toBe(415);
  const declared = await ask('{}', { ...ownPage, 'content-length': '70000' });
  expect(declared.status).toBe(413);
  const chunked = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let index = 0; index < 20; index += 1) {
        controller.enqueue(new TextEncoder().encode('x'.repeat(4096)));
      }
      controller.close();
    },
  });
  const streamed = await ask(chunked);
  expect(streamed.status).toBe(413);
});
