import { afterEach, expect, test } from 'bun:test';

import { allowConsole } from '@tools/testing/console-guard';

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
  process.env.DEV_API_URL = server.url.origin;
  return server;
}

const started: Array<{ stop: (force?: boolean) => unknown }> = [];

afterEach(() => {
  for (const server of started.splice(0)) {
    server.stop(true);
  }
  delete process.env.DEV_API_URL;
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
  started.push(api({ profile, resume: null }));
  expect(await readPublicPage()).toMatchObject({ name: 'Robin Vale', first: 'Robin' });
  started.push(api({ profile: null, resume: null }));
  expect(await readPublicPage()).toBe(null);
});

test('an API that cannot be reached gives a plain 503 page with Retry-After, and no profile', async () => {
  process.env.DEV_API_URL = 'http://127.0.0.1:9';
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
  process.env.DEV_API_URL = server.url.origin;
  return server;
}

const bank = {
  roles: [
    {
      employer: 'Quillfeather Systems',
      website: 'https://quillfeather.example',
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
      '/public/resume': { resume: null },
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
      '/public/resume': { resume: null },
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
  started.push(routes({ '/public/profile': { profile }, '/public/resume': { resume: null } }));
  expect(await readPublicPage()).toMatchObject({ name: 'Robin Vale', chat: false });
});

test('a public resume adds only an availability flag to the page', async () => {
  started.push(
    routes({
      '/public/profile': { profile },
      '/public/resume': {
        resume: {
          name: profile.name,
          contact: [],
          summary: ['Built payment tools.'],
          experience: [],
          projects: [],
          education: [],
          certifications: [],
          skills: [],
        },
      },
    }),
  );
  const page = await readPublicPage();
  expect(page?.resume).toBe(true);
  expect(JSON.stringify(page)).not.toContain('Built payment tools.');
});

test('an unavailable resume hides the PDF link without taking the page down', async () => {
  allowConsole('error', 'The public page could not read the resume, so it shows no PDF link.');
  started.push(routes({ '/public/profile': { profile } }));
  expect(await readPublicPage()).toMatchObject({ name: profile.name, resume: false });
});

test('no file of the app or a feature imports a sample module, so no canned answer or reply can ship', async () => {
  const root = new URL('../../../../', import.meta.url).pathname;
  const files = [
    ...new Bun.Glob('features/*/{components,screens}/**/*.{ts,tsx}').scanSync(root),
    ...new Bun.Glob('apps/app/{app,lib}/**/*.{ts,tsx}').scanSync(root),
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
