import { expect, spyOn, test } from 'bun:test';

import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as BoardUrls from '@repo/jobs/service/board-urls';
import * as JobBoards from '@repo/jobs/service/job-boards';
import * as Postings from '@repo/jobs/service/postings';
import * as Workday from '@repo/jobs/service/workday';
import * as Clocks from '@repo/jobs/testing/clocks';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import { Clock, Effect } from 'effect';

const posting = {
  id: '4012345',
  title: 'Platform Engineer',
  place: 'Oslo, Norway',
  html: Fixtures.hostilePosting,
};

function board(link: string): Board {
  const found = Boards.boardOf(link);
  if (!found) {
    throw new Error(`No board in ${link}`);
  }
  return found;
}

test('Greenhouse postings come from their escaped HTML as plain text', () => {
  const [first] =
    Postings.postingsOf(
      board('boards.greenhouse.io/fernwick'),
      Fixtures.greenhouseJson('fernwick', [posting]),
    ) ?? [];
  expect(first).toEqual({
    postingId: '4012345',
    title: 'Platform Engineer',
    place: 'Oslo, Norway',
    url: 'https://job-boards.greenhouse.io/fernwick/jobs/4012345',
    posting: 'Build the ledger service.\n\n• Rust & Go\n\n• On call 1 week in 6\n\nApply',
    remote: false,
    postedAt: '2026-11-18T13:30:00.000Z',
    closesAt: '2027-01-05T07:45:00.000Z',
    workplace: '',
    employment: '',
    department: 'Engineering',
    pay: '120,000–150,000 USD',
  });
});

test('each board gives the time a posting went up and its details, and nothing it does not say', () => {
  const [lever] =
    Postings.postingsOf(
      board('jobs.lever.co/ottermile'),
      Fixtures.leverJson('ottermile', [{ ...posting, id: 'a1', remote: true }]),
    ) ?? [];
  expect(lever).toMatchObject({
    postedAt: new Date(1_763_600_000_000).toISOString(),
    workplace: 'Remote',
    employment: 'Full-time',
    department: 'Engineering',
    pay: '70,000–90,000 EUR a year',
  });
  const [ashby] =
    Postings.postingsOf(
      board('jobs.ashbyhq.com/brindle'),
      Fixtures.ashbyJson('brindle', [posting]),
    ) ?? [];
  expect(ashby).toMatchObject({
    postedAt: '2026-11-19T10:00:00.000Z',
    workplace: 'On-site',
    employment: 'Full-time',
    department: 'Engineering',
    pay: '€80K – €100K',
  });
  // A Greenhouse job with no publish time has none: its update time moves with each edit.
  const json = Fixtures.greenhouseJson('fernwick', [{ ...posting, place: 'Remote, US' }]);
  const bare = {
    jobs: json.jobs.map(
      ({
        first_published: _first,
        application_deadline: _deadline,
        pay_input_ranges: _pay,
        ...job
      }) => job,
    ),
  };
  const [greenhouse] = Postings.postingsOf(board('boards.greenhouse.io/fernwick'), bare) ?? [];
  expect(greenhouse).toMatchObject({ postedAt: '', closesAt: '', workplace: 'Remote', pay: '' });
  // A time that is not one is no time at all.
  const odd = { jobs: [{ ...bare.jobs[0], first_published: 'soon' }] };
  expect(Postings.postingsOf(board('boards.greenhouse.io/fernwick'), odd)?.[0]?.postedAt).toBe('');
});

test('Lever postings join the description, the lists and the closing text, and read remote', () => {
  const json = Fixtures.leverJson('ottermile', [
    { ...posting, id: 'a1b2c3d4-0000-4000-8000-000000000001', remote: true },
  ]);
  const [first] = Postings.postingsOf(board('jobs.lever.co/ottermile'), json) ?? [];
  expect(first?.remote).toBe(true);
  expect(first?.url).toBe('https://jobs.lever.co/ottermile/a1b2c3d4-0000-4000-8000-000000000001');
  expect(first?.posting).toContain('What you will do\n• Keep the queue quiet');
  expect(first?.posting).toContain('We answer every application.');
  expect(first?.posting).not.toContain('<');
});

test('Ashby postings use their ID, skip an unlisted one, and fall back to the end of the job link', () => {
  const json = Fixtures.ashbyJson('brindle', [
    { ...posting, id: 'f00d', remote: true },
    { ...posting, id: 'cafe' },
  ]);
  const [listed, hidden] = json.jobs;
  // The documentation names no `id`, so the first posting has none here.
  const { id: _id, ...withoutId } = listed ?? {};
  const reshaped = { ...json, jobs: [withoutId, { ...hidden, isListed: false }] };
  const postings = Postings.postingsOf(board('jobs.ashbyhq.com/brindle'), reshaped) ?? [];
  expect(postings.map((item) => [item.postingId, item.remote])).toEqual([['f00d', true]]);
  expect(Postings.onePostingOf(board('jobs.ashbyhq.com/brindle/f00d'), json)?.title).toBe(
    'Platform Engineer',
  );
});

test('JSON in another shape is a board the studio cannot read, and a posting with no title is left out', () => {
  expect(
    Postings.postingsOf(board('boards.greenhouse.io/fernwick'), { jobs: 'none' }),
  ).toBeUndefined();
  expect(Postings.postingsOf(board('jobs.lever.co/ottermile'), { postings: [] })).toBeUndefined();
  expect(Postings.postingsOf(board('jobs.ashbyhq.com/brindle'), '<html>')).toBeUndefined();
  const blank = Fixtures.greenhouseJson('fernwick', [{ ...posting, title: '   ' }]);
  expect(Postings.postingsOf(board('boards.greenhouse.io/fernwick'), blank)).toEqual([]);
});

test('the server reads only the API host of each provider', () => {
  expect(BoardUrls.boardApiUrl(board('boards.greenhouse.io/fernwick'))).toBe(
    'https://boards-api.greenhouse.io/v1/boards/fernwick/jobs?content=true&pay_transparency=true',
  );
  expect(BoardUrls.boardApiUrl(board('jobs.eu.lever.co/ottermile'))).toBe(
    'https://api.eu.lever.co/v0/postings/ottermile?mode=json',
  );
  expect(BoardUrls.boardApiUrl(board('jobs.ashbyhq.com/brindle'))).toBe(
    'https://api.ashbyhq.com/posting-api/job-board/brindle?includeCompensation=true',
  );
  expect(BoardUrls.postingApiUrl(board('jobs.lever.co/ottermile/abc-1'))).toBe(
    'https://api.lever.co/v0/postings/ottermile/abc-1?mode=json',
  );
});

const workdayApi = 'https://brambleway.wd12.myworkdayjobs.com/wday/cxs/brambleway/ExternalCareers';
const workdayPosting = { ...posting, id: '42', place: 'Oslo, Norway' };

test('Workday maps details and strips HTML while keeping the list posting ID', async () => {
  const path = Fixtures.workdayPath(workdayPosting.id);
  const link = Fixtures.workdayBoardUrl + path;
  const input = board(link);
  const canonical = link.replace('/ExternalCareers', '/fr-CA/ExternalCareers');
  const fixture = Fixtures.workdayDetail(workdayPosting);
  const outcome = await Effect.runPromise(
    Workday.readPosting(input, (url) => {
      expect(url).toBe(workdayApi + path);
      return Effect.succeed({
        jobPostingInfo: {
          ...fixture.jobPostingInfo,
          additionalLocations: ['Oslo, Norway', 'Stockholm'],
          externalUrl: `${canonical}?source=directory#share`,
          remoteType: 'Hybrid',
          timeType: 'Part time',
        },
      });
    }),
  );
  expect(outcome).toMatchObject({
    postingId: path,
    place: 'Oslo, Norway; Stockholm',
    postedAt: '2026-11-20T00:00:00.000Z',
    url: canonical,
    workplace: 'Hybrid',
    remote: false,
    employment: 'Part-time',
    posting: 'Build the ledger service.\n\n• Rust & Go\n\n• On call 1 week in 6\n\nApply',
  });
});

test('Workday maps relative dates against the Effect clock and infers workplace from place', async () => {
  const clock = Clocks.makeManualClock(Date.UTC(2026, 11, 27, 17, 0));
  const fixture = Fixtures.workdayPage(
    globalThis.Array.from({ length: 5 }, (_, id) => ({
      ...workdayPosting,
      id: String(id),
      place: 'Remote',
    })),
  );
  const labels = [
    'Posted Today',
    'Posted Yesterday',
    'Posted 5 Days Ago',
    'Posted 30+ Days Ago',
    'Soon',
  ];
  const outcome = await Effect.runPromise(
    Workday.readBoard(board(Fixtures.workdayBoardUrl), (_url, body) =>
      body
        ? Effect.succeed({
            ...fixture,
            jobPostings: fixture.jobPostings.map((row, index) => ({
              ...row,
              postedOn: labels[index],
            })),
          })
        : Effect.fail(new BoardUnread({ problem: 'gone', detail: 'No detail' })),
    ).pipe(Effect.provideService(Clock.Clock, clock.clock)),
  );
  expect(outcome.map(({ postedAt }) => postedAt)).toEqual([
    '2026-12-27T00:00:00.000Z',
    '2026-12-26T00:00:00.000Z',
    '2026-12-22T00:00:00.000Z',
    '2026-11-27T00:00:00.000Z',
    '',
  ]);
  expect(outcome.every(({ remote, workplace }) => remote && workplace === 'Remote')).toBe(true);
});

test('Workday filters every valid summary before limiting detail requests and survives detail errors', async () => {
  const offsets: number[] = [];
  const detailUrls: string[] = [];
  const visited: string[] = [];
  let inFlight = 0;
  let peak = 0;
  const outcome = await Effect.runPromise(
    Workday.readBoard(
      board(Fixtures.workdayBoardUrl),
      (url, body) => {
        if (body) {
          const { offset } = JSON.parse(body) as { offset: number };
          offsets.push(offset);
          const postings = globalThis.Array.from({ length: 20 }, (_, index) => ({
            ...workdayPosting,
            id: String(offset + index),
            title: index % 2 === 0 ? 'Open role' : 'Skip role',
          }));
          return Effect.succeed(Fixtures.workdayPage(postings, 120));
        }
        const id = url.split('_R').at(-1) ?? '';
        return Effect.gen(function* () {
          detailUrls.push(url);
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          yield* Effect.sleep('2 millis');
          inFlight -= 1;
          if (id === '0') {
            return yield* new BoardUnread({
              problem: 'no-answer',
              detail: 'Individual read failed',
            });
          }
          return Fixtures.workdayDetail({ ...workdayPosting, id, remote: true });
        });
      },
      ({ title, place }) => {
        visited.push(title);
        return title === 'Open role' && place === 'Oslo, Norway';
      },
    ),
  );
  expect(offsets).toEqual([0, 20, 40, 60, 80]);
  expect(visited).toHaveLength(100);
  expect(detailUrls.toSorted()).toEqual(
    globalThis.Array.from(
      { length: 20 },
      (_, i) => workdayApi + Fixtures.workdayPath(String(2 * i)),
    ).toSorted(),
  );
  expect(peak).toBeGreaterThan(1);
  expect(peak).toBeLessThanOrEqual(4);
  expect(outcome).toHaveLength(50);
  expect(outcome[0]).toMatchObject({ title: 'Open role', posting: '' });
  expect(outcome[1]).toMatchObject({
    title: 'Platform Engineer',
    workplace: 'Remote',
    remote: true,
    employment: 'Full-time',
  });
  expect(outcome.at(-1)).toMatchObject({ title: 'Open role', posting: '' });
});

test('the live Workday client posts list JSON, gets details, and rejects redirects and oversized answers', async () => {
  const fetch = spyOn(globalThis, 'fetch');
  const responses: Response[] = [
    Response.json(Fixtures.workdayPage([workdayPosting])),
    Response.json(Fixtures.workdayDetail(workdayPosting)),
    new Response(null, { status: 302, headers: { location: 'https://untrusted.example' } }),
    new Response(null, { headers: { 'content-length': '10000001' } }),
    new Response(new Uint8Array(10_000_001)),
    new Response(null, { status: 404 }),
  ];
  fetch.mockImplementation(
    Object.assign(
      () => {
        const response = responses.shift();
        return response
          ? Promise.resolve(response)
          : Promise.reject(new Error('Unexpected Workday request.'));
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  );
  try {
    const input = board(Fixtures.workdayBoardUrl);
    const link = board(Fixtures.workdayBoardUrl + Fixtures.workdayPath(workdayPosting.id));
    const [list, failures] = await Effect.runPromise(
      Effect.gen(function* () {
        const client = yield* JobBoards.JobBoards;
        const read = yield* client.readBoard(input);
        const rejected = yield* Effect.forEach([1, 2, 3, 4], () =>
          client.readPosting(link).pipe(Effect.flip),
        );
        return [read, rejected] as const;
      }).pipe(Effect.provide(JobBoards.JobBoardsLive)),
    );
    expect(list[0]).toMatchObject({ workplace: 'On-site', employment: 'Full-time' });
    expect(failures.map(({ problem }) => problem)).toEqual([
      'unreadable',
      'unreadable',
      'unreadable',
      'gone',
    ]);
    expect(failures[2]?.detail).toContain('sent more than 10000000 bytes');
    expect(fetch).toHaveBeenCalledTimes(6);
    expect(fetch.mock.calls[0]).toEqual([
      `${workdayApi}/jobs`,
      expect.objectContaining({
        method: 'POST',
        redirect: 'manual',
        headers: expect.objectContaining({
          accept: 'application/json',
          'content-type': 'application/json',
        }),
        body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: '' }),
      }),
    ]);
    expect(
      fetch.mock.calls.slice(1).map(([url, init]) => [url, init?.method, init?.redirect]),
    ).toEqual(
      globalThis.Array.from({ length: 5 }, () => [
        workdayApi + Fixtures.workdayPath(workdayPosting.id),
        undefined,
        'manual',
      ]),
    );
  } finally {
    fetch.mockRestore();
  }
});
