import { afterEach, expect, test } from 'bun:test';

import { readProfile } from '@/lib/public-page/read-public';

/** An invented public profile, as `GET /public/profile` returns it. */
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

const started: Array<ReturnType<typeof Bun.serve>> = [];

/** A stand-in API whose answer to the read numbered `n`, from 1, comes from `answer`. */
function api(answer: (n: number) => Response | Promise<Response>) {
  let reads = 0;
  const server = Bun.serve({
    port: 0,
    fetch: () => {
      reads += 1;
      return answer(reads);
    },
  });
  started.push(server);
  process.env.DEV_API_URL = server.url.origin;
  return { reads: () => reads };
}

afterEach(() => {
  for (const server of started.splice(0)) {
    server.stop(true);
  }
  delete process.env.DEV_API_URL;
});

test('an API that wakes slowly still answers the first visitor', async () => {
  // A Durable Object that wakes, builds the API and checks its migrations can take seconds.
  api(
    () =>
      new Promise((resolve) => {
        setTimeout(() => resolve(Response.json({ profile })), 3500);
      }),
  );
  expect(await readProfile()).toEqual(profile);
});

test('an API that is still starting gets one more try, and its answer shows', async () => {
  const stand = api((n) =>
    n === 1 ? new Response('starting', { status: 503 }) : Response.json({ profile }),
  );
  expect(await readProfile()).toEqual(profile);
  expect(stand.reads()).toBe(2);
});

test('an API that stays down reads as unavailable after two tries, within a second', async () => {
  const stand = api(() => new Response('down', { status: 502 }));
  const before = performance.now();
  expect(await readProfile()).toBe('unavailable');
  expect(stand.reads()).toBe(2);
  expect(performance.now() - before).toBeLessThan(1000);
  process.env.DEV_API_URL = 'http://127.0.0.1:9';
  expect(await readProfile()).toBe('unavailable');
});

test('a refusal of the API is final, with no second try', async () => {
  const stand = api(() => new Response('no', { status: 404 }));
  expect(await readProfile()).toBe('unavailable');
  expect(stand.reads()).toBe(1);
});
