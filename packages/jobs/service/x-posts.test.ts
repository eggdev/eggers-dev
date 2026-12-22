import { expect, test } from 'bun:test';

import * as Sources from '@repo/jobs/contract/sources';
import * as XPosts from '@repo/jobs/service/x-posts';

test('the query asks for any title word with a hiring word, no retweet or reply, in English, without the excluded words', () => {
  expect(
    XPosts.xQueryOf(['senior frontend', 'staff engineer', 'React'], ['intern', 'sales lead']),
  ).toBe(
    '("senior frontend" OR "staff engineer" OR React) (hiring OR "we\'re hiring" OR "is hiring" OR "join us") -is:retweet -is:reply lang:en -intern -"sales lead"',
  );
});

test('the query stays within X’s 512 characters by dropping the last words, and is empty with no title word', () => {
  const many = globalThis.Array.from(
    { length: 40 },
    (_, index) => `principal platform engineer ${index}`,
  );
  const query = XPosts.xQueryOf(many, many);
  expect(query.length).toBeLessThanOrEqual(Sources.sourceLimits.xQueryLength);
  expect(query).toStartWith('("principal platform engineer 0" OR');
  expect(XPosts.xQueryOf([], ['intern'])).toBe('');
  expect(XPosts.xQueryOf(['"', '  '], [])).toBe('');
  // A quote inside a word never breaks the query.
  expect(XPosts.xQueryOf(['c"++'], [])).toStartWith('("c++")');
});

test('a search answer gives each post with its author and its expanded links', () => {
  const posts = XPosts.xPostsOf({
    data: [
      {
        id: '1900000000000000002',
        text: 'We are hiring a Senior Frontend Engineer! https://t.co/abc',
        author_id: '77',
        created_at: '2026-12-01T10:00:00.000Z',
        entities: {
          urls: [
            { url: 'https://t.co/abc', expanded_url: 'https://jobs.lever.co/ottermile/1234-abcd' },
            { url: 'https://t.co/x', expanded_url: 'mailto:nobody' },
          ],
        },
      },
    ],
    includes: { users: [{ id: '77', name: 'Ottermile', username: 'ottermile' }] },
    meta: { result_count: 1, newest_id: '1900000000000000002' },
  });
  expect(posts).toEqual([
    {
      id: '1900000000000000002',
      text: 'We are hiring a Senior Frontend Engineer! https://t.co/abc',
      createdAt: '2026-12-01T10:00:00.000Z',
      authorName: 'Ottermile',
      username: 'ottermile',
      links: ['https://jobs.lever.co/ottermile/1234-abcd'],
    },
  ]);
  expect(XPosts.xPostsOf({ meta: { result_count: 0 } })).toEqual([]);
  expect(XPosts.xPostsOf({ data: 'nope' })).toBeUndefined();
  expect(XPosts.xPostUrl({ id: '5', username: 'ottermile' })).toBe(
    'https://x.com/ottermile/status/5',
  );
});

test('the search address names the fields, the expansion, the size and the post to start after', () => {
  const url = new URL(XPosts.searchUrl('engineer hiring', 12, '1900'));
  expect(url.origin + url.pathname).toBe('https://api.x.com/2/tweets/search/recent');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    query: 'engineer hiring',
    max_results: '12',
    'tweet.fields': 'created_at,author_id,entities',
    expansions: 'author_id',
    'user.fields': 'name,username',
    since_id: '1900',
  });
  expect(new URL(XPosts.searchUrl('q', 10, '')).searchParams.has('since_id')).toBe(false);
});
