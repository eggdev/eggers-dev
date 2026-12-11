import { expect, test } from 'bun:test';

import { GET, HEAD } from '@/app/resume.pdf+api';

const request = (method = 'GET') => new Request('http://site.test/resume.pdf', { method });

async function withApi(body: unknown, run: () => Promise<void>, status = 200) {
  using server = Bun.serve({
    port: 0,
    fetch: (incoming) =>
      new URL(incoming.url).pathname === '/public/resume'
        ? Response.json(body, { status })
        : new Response(null, { status: 404 }),
  });
  const previous = process.env.DEV_API_URL;
  process.env.DEV_API_URL = server.url.origin;
  try {
    await run();
  } finally {
    if (previous === undefined) {
      delete process.env.DEV_API_URL;
    } else {
      process.env.DEV_API_URL = previous;
    }
  }
}

test('the web route serves a PDF inline with a safe ASCII filename and supports HEAD', async () => {
  await withApi(
    {
      resume: {
        name: 'José "Jo" Nuñez',
        contact: [],
        summary: ['Built payment tools.'],
        experience: [],
        projects: [],
        education: [],
        certifications: [],
        skills: [],
      },
    },
    async () => {
      const response = await GET(request());
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('application/pdf');
      expect(response.headers.get('content-disposition')).toBe(
        'inline; filename="Jose-Jo-Nunez-Resume.pdf"',
      );
      expect(response.headers.get('cache-control')).toBe('private, no-cache');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      const bytes = await response.text();
      expect(bytes.startsWith('%PDF-')).toBe(true);
      expect(bytes).toContain('Built payment tools.');
      expect(bytes.trimEnd().endsWith('%%EOF')).toBe(true);
      const head = await HEAD(request('HEAD'));
      expect(head.status).toBe(200);
      expect(head.headers.get('content-disposition')).toBe(
        response.headers.get('content-disposition'),
      );
      expect(await head.text()).toBe('');
    },
  );
});

test('the PDF is a non-cacheable 404 until there is a public resume', async () => {
  await withApi({ resume: null }, async () => {
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.has('content-disposition')).toBe(false);
  });
});

test('an unreadable or unavailable API answers 503 with Retry-After and no cached PDF', async () => {
  for (const status of [200, 503]) {
    await withApi(
      {},
      async () => {
        const response = await GET(request());
        expect(response.status).toBe(503);
        expect(response.headers.get('retry-after')).toBe('30');
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.text()).toBe('');
      },
      status,
    );
  }
});
