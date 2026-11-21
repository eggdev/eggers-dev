import { afterEach, expect, test } from 'bun:test';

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

test('with no chat, as in a production build, the page carries no bank', async () => {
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
  started.push(api({ profile, bank }));
  const page = await readPublicPage();
  expect(page).toMatchObject({ name: 'Robin Vale', projects: [], questions: [] });
  expect(JSON.stringify(page)).not.toContain('Quillfeather');
});
