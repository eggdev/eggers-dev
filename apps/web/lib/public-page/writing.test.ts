import { expect, test } from 'bun:test';

import { createWorkerHandler } from '@/lib/worker-handler';

const origin = 'https://eggers.dev';
const publishedAt = '2026-12-12T00:00:00.000Z';
const updatedAt = '2026-12-13T00:00:00.000Z';
const recent = {
  title: 'A & B',
  slug: 'a-and-b',
  summary: 'A useful summary.',
  publishedAt,
  updatedAt,
  showInSearch: true,
};
const older = {
  ...recent,
  title: 'Older',
  slug: 'older',
  publishedAt: '2026-12-01T00:00:00.000Z',
  showInSearch: false,
};
const article = {
  ...recent,
  body: [
    '## A heading',
    '### A nested heading',
    'A paragraph with **bold**, _emphasis_, `<p>` and [a link](/writing).',
    '3. First\n   - Nested\n4. Fourth',
    '> A quote',
    '```ts\nconst text = "<code>";\n```',
    '<div>Literal HTML</div>',
    '[Plain label](data:text/plain,unsafe)',
    '[Other plain label](//example.test)',
  ].join('\n\n'),
  searchTitle: '',
  searchDescription: '',
  previewImage: '',
};

const profile = {
  name: 'Ada Lovelace',
  headline: 'Engineer',
  pitch: 'Building analytical engines.',
  email: '',
  phone: '',
  place: '',
  links: [],
  searchTitle: '',
  searchDescription: '',
  previewImage: '',
  showInSearch: true,
  updatedAt,
};

const worker = createWorkerHandler({
  scripts: ['/assets/public.js'],
  styles: ['/assets/public.css'],
  preloads: ['/assets/preloaded.js'],
  studioHtml: '<html>Studio</html>',
});

type Fixture = {
  readonly posts?: unknown;
  readonly details?: unknown;
  readonly upstreamStatus?: number;
  readonly chat?: boolean;
};

function fixture(options: Fixture = {}) {
  const calls: string[] = [];
  const env = {
    SITE_ORIGIN: origin,
    ASSETS: { fetch: () => Promise.resolve(new Response('Asset fallback')) },
    API: {
      fetch: (input: Request | string | URL) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        calls.push(`${url.pathname}${url.search}`);
        const reads = new Map<string, unknown>([
          ['/public/profile', { profile }],
          ['/public/resume', { resume: null }],
          ['/public/chat/status', { connected: options.chat ?? false }],
          [
            '/public/bank',
            {
              bank: {
                roles: [],
                projects: [],
                education: [],
                certifications: [],
                technologies: [],
              },
            },
          ],
          ['/public/writing', { posts: options.posts ?? [older, recent] }],
          [
            '/public/writing/a-and-b',
            { post: options.details === undefined ? article : options.details },
          ],
        ]);
        const status =
          url.pathname === '/public/writing/a-and-b' ? options.upstreamStatus : undefined;
        const data = reads.get(url.pathname);
        return Promise.resolve(
          status || data === undefined
            ? new Response(null, { status: status ?? 404 })
            : Response.json(data),
        );
      },
    },
  };
  return {
    calls,
    request: (path: string, method = 'GET') =>
      worker.fetch(new Request(`${origin}${path}`, { method }), env),
  };
}

test('homepage shows up to five newest writing links beside chat and in the mobile disclosure', async () => {
  const extras = ['b', 'c', 'd', 'e'].map((slug) => ({ ...recent, slug, title: slug }));
  const { calls, request } = fixture({ posts: [older, ...extras, recent], chat: true });
  const response = await request('/');
  const html = await response.text();
  expect(response.status).toBe(200);
  expect(calls).toContain('/public/writing?limit=5');
  expect(html).toContain('id="public-chat-root"');
  expect(html).toContain('<aside');
  expect(html).toContain('<summary');
  expect(html).toContain('Writing menu');
  expect(html).toContain('gap-2');
  expect(html).not.toContain('absolute inset-x-0 top-full');
  expect(html.match(/>All writing</gu)).toHaveLength(2);
  expect(html.match(/href="\/writing\/(?:b|c|d|e|a-and-b)"/gu)).toHaveLength(10);
  expect(html).toContain('A &amp; B');
  expect(html).not.toContain('/writing/older');
  expect(html).toContain('/assets/public.js');
});

test('homepage hides writing navigation for empty or malformed lists and preserves the profile', async () => {
  for (const posts of [[], [{ ...recent, slug: '../elsewhere' }]]) {
    const { request } = fixture({ posts });
    const response = await request('/');
    const html = await response.text();
    expect(html).toContain('Ada Lovelace');
    expect(html).not.toContain('Writing menu');
    expect(html).not.toContain('All writing');
    expect(html).not.toContain('public-chat-root');
  }
});

test('archive is server rendered, ordered by publication date, and links to all published posts', async () => {
  const { calls, request } = fixture();
  const response = await request('/writing?ref=share');
  const html = await response.text();
  expect(response.status).toBe(200);
  expect(calls).toEqual(['/public/writing']);
  expect(html).toContain('<h1');
  expect(html).toContain('<link rel="canonical" href="https://eggers.dev/writing">');
  expect(html).toContain(recent.summary);
  expect(html).toContain(`datetime="${publishedAt}"`);
  expect(html.indexOf('href="/writing/a-and-b"')).toBeLessThan(
    html.indexOf('href="/writing/older"'),
  );
  expect(html).not.toContain('<script');
  const empty = await fixture({ posts: [] }).request('/writing');
  expect(await empty.text()).toContain('No posts have been published yet.');
});

test('article safely renders Markdown and metadata without executable scripts', async () => {
  const response = await fixture().request('/writing/a-and-b?ref=share');
  const html = await response.text();
  expect(response.status).toBe(200);
  expect(html).toContain('<title>A &amp; B</title>');
  expect(html).toContain('name="description" content="A useful summary."');
  expect(html).toContain('name="robots" content="index, follow"');
  expect(html).toContain('<link rel="canonical" href="https://eggers.dev/writing/a-and-b">');
  expect(html).toContain('property="og:type" content="article"');
  expect(html).toContain('name="twitter:card" content="summary"');
  expect(html).toContain('"@type":"BlogPosting"');
  expect(html).toContain('"datePublished":"2026-12-12T00:00:00.000Z"');
  expect(html).toContain('<h2');
  expect(html).toContain('<h3');
  expect(html).toContain('<strong>bold</strong>');
  expect(html).toContain('<em>emphasis</em>');
  expect(html).toContain('href="/writing">a link</a>');
  expect(html).toContain('pointer-coarse:min-h-11 pointer-coarse:min-w-11');
  expect(html).toContain('<ol start="3"');
  expect(html).toContain('<ul class="list-disc');
  expect(html).toContain('<blockquote');
  expect(html).toContain('<code>const text = &quot;&lt;code&gt;&quot;;</code>');
  expect(html).toContain('&lt;div&gt;Literal HTML&lt;/div&gt;');
  expect(html).not.toContain('href="data:');
  expect(html).not.toContain('href="//');
  expect(html).not.toContain('/assets/public.js');
  expect(html).not.toContain('/assets/preloaded.js');
  expect(html.match(/<script\b/gu)).toHaveLength(1);
});

test('article honors search overrides, noindex and a valid image while escaping metadata', async () => {
  const details = {
    ...article,
    title: '<title>',
    searchTitle: 'A "search" title',
    searchDescription: 'A </script> description',
    previewImage: 'https://images.example.test/preview.png',
    showInSearch: false,
  };
  const response = await fixture({ details }).request('/writing/a-and-b');
  const html = await response.text();
  expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  expect(html).toContain('A &quot;search&quot; title');
  expect(html).toContain('A &lt;/script&gt; description');
  expect(html).toContain(String.raw`A \u003c/script\u003e description`);
  expect(html).toContain('property="og:image" content="https://images.example.test/preview.png"');
  expect(html).toContain('name="twitter:card" content="summary_large_image"');
  const invalid = { ...details, previewImage: 'data:text/plain,unsafe' };
  const unsafeImage = await fixture({ details: invalid }).request('/writing/a-and-b');
  expect(await unsafeImage.text()).not.toContain('og:image');
});

test('archive and article preserve GET status and headers on HEAD and reject writes', async () => {
  for (const path of ['/writing', '/writing/a-and-b', '/writing/draft']) {
    const { request } = fixture();
    const get = await request(path);
    const head = await request(path, 'HEAD');
    expect(head.status).toBe(get.status);
    expect([...head.headers]).toEqual([...get.headers]);
    expect(await head.text()).toBe('');
    const post = await request(path, 'POST');
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET, HEAD');
  }
});

test('writing distinguishes missing, malformed and unavailable data', async () => {
  const { calls, request } = fixture();
  for (const path of ['/writing/%2Fstudio', '/writing/a/b', '/writing/%']) {
    const response = await request(path);
    expect(response.status).toBe(404);
  }
  expect(calls).toEqual([]);
  const draft = await request('/writing/draft');
  expect(draft.status).toBe(404);
  for (const method of ['GET', 'HEAD']) {
    for (const env of [
      fixture({ details: null }),
      fixture({ details: { ...article, slug: 'different' } }),
      fixture({ upstreamStatus: 503 }),
    ]) {
      const response = await env.request('/writing/a-and-b', method);
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toBe('30');
      expect(response.headers.get('cache-control')).toBe('no-store');
      if (method === 'HEAD') {
        expect(await response.text()).toBe('');
      }
    }
  }
  const malformed = await fixture({ posts: {} }).request('/writing');
  expect(malformed.status).toBe(503);
});

test('sitemap includes the archive and indexable articles with their last modified date', async () => {
  const { request } = fixture();
  const response = await request('/sitemap.xml');
  const xml = await response.text();
  expect(response.status).toBe(200);
  expect(xml).toContain('<loc>https://eggers.dev/</loc>');
  expect(xml).toContain('<loc>https://eggers.dev/writing</loc>');
  expect(xml).toContain(
    `<loc>https://eggers.dev/writing/a-and-b</loc><lastmod>${updatedAt}</lastmod>`,
  );
  expect(xml).not.toContain('/writing/older');
  const head = await request('/sitemap.xml', 'HEAD');
  expect(await head.text()).toBe('');
});
