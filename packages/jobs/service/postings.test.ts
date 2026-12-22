import { expect, test } from 'bun:test';

import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as BoardUrls from '@repo/jobs/service/board-urls';
import * as Postings from '@repo/jobs/service/postings';
import * as Fixtures from '@repo/jobs/testing/fixtures';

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
