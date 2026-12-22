import { expect, test } from 'bun:test';

import * as HackerNews from '@repo/jobs/service/hacker-news';
import * as HnComments from '@repo/jobs/service/hn-comments';
import * as Fixtures from '@repo/jobs/testing/fixtures';

test('a piped first line gives the company, the title, the place, the workplace, the pay and the link', () => {
  expect(HnComments.hnJobOf(Fixtures.hnCommentHtml.piped)).toMatchObject({
    company: 'Quillfeather',
    titles: ['Senior Frontend Engineer'],
    place: 'Oslo, Norway',
    remote: false,
    workplace: 'Hybrid',
    employment: 'Full-time',
    pay: 'NOK 900k–1.1M',
    url: 'https://jobs.ashbyhq.com/quillfeather/5f1c2d3e',
    email: '',
  });
});

test('a line with several titles lists each one, drops the YC batch and finds the email', () => {
  const job = HnComments.hnJobOf(Fixtures.hnCommentHtml.severalTitles);
  expect(job.company).toBe('Ottermile');
  expect(job.titles).toEqual(['Staff Engineer', 'Senior Frontend Engineer']);
  expect(job.place).toBe('REMOTE (US & EU)');
  expect(job.remote).toBe(true);
  expect(job.workplace).toBe('Remote');
  expect(job.email).toBe('jobs@ottermile.example');
  expect(job.url).toBe('');
});

test('a place with a remote mark is both a place and remote, and an on-site post is not remote', () => {
  expect(HnComments.hnJobOf(Fixtures.hnCommentHtml.placeAndRemote)).toMatchObject({
    company: 'Fernwick Labs',
    titles: ['Frontend Developer'],
    place: 'Berlin, Germany / REMOTE',
    remote: true,
    url: 'https://fernwick.example/careers',
  });
  expect(HnComments.hnJobOf(Fixtures.hnCommentHtml.onsite)).toMatchObject({
    place: 'San Francisco',
    remote: false,
    workplace: 'On-site',
  });
});

test('a stack of technologies and a pay in rupees are not the place', () => {
  expect(HnComments.hnJobOf(Fixtures.hnCommentHtml.stackAndRupees)).toMatchObject({
    company: 'Larchwood',
    titles: ['Senior Backend Engineer'],
    place: 'Pune, India',
    pay: '₹30–40 LPA',
  });
});

test('a link in the first line is kept with https, and a line with no fields gives no company or title', () => {
  expect(HnComments.hnJobOf(Fixtures.hnCommentHtml.linkInLine).url).toBe(
    'https://mossgate.example/jobs',
  );
  const plain = HnComments.hnJobOf(Fixtures.hnCommentHtml.noFields);
  expect(plain).toMatchObject({ company: '', titles: [] });
  expect(plain.head).toBe(
    'We are hiring a senior frontend engineer to join our tiny team in Oslo!',
  );
  expect(plain.text).toContain('Write to us.');
});

test('the thread is the latest "Who is hiring?" story, and only top-level comments with text count', () => {
  const thread = HackerNews.threadOf({
    hits: [
      {
        objectID: '900',
        title: 'Ask HN: Who wants to be hired? (December 2026)',
        created_at_i: 20,
      },
      { objectID: '899', title: 'Ask HN: Who is hiring? (December 2026)', created_at_i: 20 },
      { objectID: '700', title: 'Ask HN: Who is hiring? (November 2026)', created_at_i: 10 },
    ],
  });
  expect(thread).toEqual({ id: '899', createdAt: 20 });
  expect(HackerNews.threadOf({ hits: [] })).toBeUndefined();
  expect(HackerNews.threadOf({ nothing: true })).toBeNull();
  const page = HackerNews.commentsOf(
    { id: '899', createdAt: 20 },
    {
      nbPages: 1,
      hits: [
        {
          objectID: '1',
          author: 'a',
          comment_text: Fixtures.hnCommentHtml.piped,
          created_at_i: 30,
          parent_id: 899,
        },
        {
          objectID: '2',
          author: 'b',
          comment_text: 'Still hiring?',
          created_at_i: 31,
          parent_id: 1,
        },
        { objectID: '3', author: 'c', comment_text: null, created_at_i: 32, parent_id: 899 },
      ],
    },
  );
  expect(page?.comments.map((comment) => comment.id)).toEqual(['1']);
  expect(HnComments.hnCommentUrl('1')).toBe('https://news.ycombinator.com/item?id=1');
});

test('a first line with a script or a tag keeps only its text', () => {
  const job = HnComments.hnJobOf(
    '<script>alert(1)</script><i>Acme</i> | Frontend Engineer <img src=x onerror="alert(2)"> | Remote<p>More.',
  );
  expect(job).toMatchObject({ company: 'Acme', titles: ['Frontend Engineer'], place: 'Remote' });
  expect(job.head).not.toContain('<');
});
