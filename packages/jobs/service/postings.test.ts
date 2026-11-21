import { expect, test } from 'bun:test';

import { boardOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { boardApiUrl, onePostingOf, postingApiUrl, postingsOf } from '@repo/jobs/service/postings';
import { ashbyJson, greenhouseJson, hostilePosting, leverJson } from '@repo/jobs/testing/fixtures';

const posting = {
  id: '4012345',
  title: 'Platform Engineer',
  place: 'Oslo, Norway',
  html: hostilePosting,
};

function board(link: string): Board {
  const found = boardOf(link);
  if (!found) {
    throw new Error(`No board in ${link}`);
  }
  return found;
}

test('Greenhouse postings come from their escaped HTML as plain text', () => {
  const [first] =
    postingsOf(board('boards.greenhouse.io/fernwick'), greenhouseJson('fernwick', [posting])) ?? [];
  expect(first).toEqual({
    postingId: '4012345',
    title: 'Platform Engineer',
    place: 'Oslo, Norway',
    url: 'https://job-boards.greenhouse.io/fernwick/jobs/4012345',
    posting: 'Build the ledger service.\n\n• Rust & Go\n\n• On call 1 week in 6\n\nApply',
    remote: false,
  });
});

test('Lever postings join the description, the lists and the closing text, and read remote', () => {
  const json = leverJson('ottermile', [
    { ...posting, id: 'a1b2c3d4-0000-4000-8000-000000000001', remote: true },
  ]);
  const [first] = postingsOf(board('jobs.lever.co/ottermile'), json) ?? [];
  expect(first?.remote).toBe(true);
  expect(first?.url).toBe('https://jobs.lever.co/ottermile/a1b2c3d4-0000-4000-8000-000000000001');
  expect(first?.posting).toContain('What you will do\n• Keep the queue quiet');
  expect(first?.posting).toContain('We answer every application.');
  expect(first?.posting).not.toContain('<');
});

test('Ashby postings use their ID, skip an unlisted one, and fall back to the end of the job link', () => {
  const json = ashbyJson('brindle', [
    { ...posting, id: 'f00d', remote: true },
    { ...posting, id: 'cafe' },
  ]);
  const [listed, hidden] = json.jobs;
  // The documentation names no `id`, so the first posting has none here.
  const { id: _id, ...withoutId } = listed ?? {};
  const reshaped = { ...json, jobs: [withoutId, { ...hidden, isListed: false }] };
  const postings = postingsOf(board('jobs.ashbyhq.com/brindle'), reshaped) ?? [];
  expect(postings.map((item) => [item.postingId, item.remote])).toEqual([['f00d', true]]);
  expect(onePostingOf(board('jobs.ashbyhq.com/brindle/f00d'), json)?.title).toBe(
    'Platform Engineer',
  );
});

test('JSON in another shape is a board the studio cannot read, and a posting with no title is left out', () => {
  expect(postingsOf(board('boards.greenhouse.io/fernwick'), { jobs: 'none' })).toBeUndefined();
  expect(postingsOf(board('jobs.lever.co/ottermile'), { postings: [] })).toBeUndefined();
  expect(postingsOf(board('jobs.ashbyhq.com/brindle'), '<html>')).toBeUndefined();
  const blank = greenhouseJson('fernwick', [{ ...posting, title: '   ' }]);
  expect(postingsOf(board('boards.greenhouse.io/fernwick'), blank)).toEqual([]);
});

test('the server reads only the API host of each provider', () => {
  expect(boardApiUrl(board('boards.greenhouse.io/fernwick'))).toBe(
    'https://boards-api.greenhouse.io/v1/boards/fernwick/jobs?content=true',
  );
  expect(boardApiUrl(board('jobs.eu.lever.co/ottermile'))).toBe(
    'https://api.eu.lever.co/v0/postings/ottermile?mode=json',
  );
  expect(boardApiUrl(board('jobs.ashbyhq.com/brindle'))).toBe(
    'https://api.ashbyhq.com/posting-api/job-board/brindle',
  );
  expect(postingApiUrl(board('jobs.lever.co/ottermile/abc-1'))).toBe(
    'https://api.lever.co/v0/postings/ottermile/abc-1?mode=json',
  );
});
