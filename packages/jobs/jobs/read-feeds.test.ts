import { expect, test } from 'bun:test';

import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import * as Sources from '@repo/jobs/contract/sources';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import * as ReadHn from '@repo/jobs/jobs/read-hn';
import * as ReadX from '@repo/jobs/jobs/read-x';
import * as Sources2 from '@repo/jobs/repo/sources';
import * as Catalog from '@repo/jobs/service/catalog';
import type { HnComment } from '@repo/jobs/service/hn-comments';
import type { XPost } from '@repo/jobs/service/x-posts';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';

const thread = { id: '899', createdAt: Math.floor(Date.now() / 1000) - 3 * 24 * 60 * 60 };

const comment = (id: string, html: string, minutes: number): HnComment => ({
  id,
  author: `poster${id}`,
  html,
  createdAt: thread.createdAt + minutes * 60,
});

const post = (index: number, text: string, links: ReadonlyArray<string> = []): XPost => ({
  id: String(1_900_000_000_000_000_000n + BigInt(index)),
  text,
  createdAt: new Date(Date.UTC(2026, 11, 1, 10, 0, index)).toISOString(),
  authorName: `Poster ${index}`,
  username: `poster${index}`,
  links,
});

/** `count` new hiring posts, as an hour of X brings them; `from` keeps their IDs growing. */
const hiring = (from: number, count: number) =>
  globalThis.Array.from({ length: count }, (_, index) =>
    post(
      from + index,
      `We're hiring a Senior Frontend Engineer, number ${from + index}. Remote is fine.`,
    ),
  );

test('X reads at most 50 posts a UTC day across runs, retries and failures, and starts again the next day', async () => {
  const x = Jobs.fakeX();
  const sources = { ...Jobs.noSources(), x };
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.prefer({ titleWords: ['frontend engineer'] });
      x.setPosts(hiring(0, 30));
      yield* Discovery.runOnce(ReadX.readX, 'run-1');
      // The same run again, as the job runner retries it: no second reservation, no search.
      yield* Discovery.runOnce(ReadX.readX, 'run-1');
      // A run whose search fails keeps its reservation, since X may have billed it.
      x.fail('no-answer');
      yield* Discovery.runOnce(ReadX.readX, 'run-2');
      x.fail();
      // Each later run finds 30 new posts, more than the day allows.
      for (let run = 3; run <= 12; run += 1) {
        x.setPosts(hiring(run * 100, 30));
        yield* Discovery.runOnce(ReadX.readX, `run-${run}`);
      }
      const day = yield* Discovery.sourceRow('x');
      const { jobs } = yield* Discovery.stored;
      // The next UTC day has its own 50.
      yield* Sources2.saveSource(yield* Database2.Database, { ...day, day: '2000-01-01' });
      x.setPosts(hiring(5000, 30));
      yield* Discovery.runOnce(ReadX.readX, 'run-13');
      return { day, jobs: jobs.length, next: yield* Discovery.sourceRow('x') };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), undefined, sources))),
  );
  const asked = x.searches.map((search) => search.maxResults);
  expect(Sources.sourceLimits.xReadsPerDay).toBe(50);
  // 12, a failed 12, 12, 12, then nothing for eight runs; the next day 12 again.
  expect(asked).toEqual([12, 12, 12, 12, 12]);
  // X billed 36 posts that day and 12 the next; the day's counter holds 48, with the failed search's 12.
  expect(x.billed.count).toBe(36 + 12);
  expect(result.day.dayReads).toBe(48);
  expect(result.day.dayReads).toBeLessThanOrEqual(Sources.sourceLimits.xReadsPerDay);
  expect(result.jobs).toBe(36);
  // A search starts after the newest post that a search before it read.
  expect(x.searches[2]?.sinceId).toBe(post(29, '').id);
  expect(
    x.searches.every((search) => search.maxResults >= Sources.sourceLimits.xLeastResults),
  ).toBe(true);
  expect(result.next.dayReads).toBe(12);
});

test('X counts only the posts it returned, and never asks past what the day has left', async () => {
  const x = Jobs.fakeX();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.prefer({ titleWords: ['frontend engineer'] });
      x.setPosts(hiring(0, 3));
      yield* Discovery.runOnce(ReadX.readX);
      const few = yield* Discovery.sourceRow('x');
      yield* Sources2.saveSource(yield* Database2.Database, { ...few, dayReads: 39 });
      x.setPosts(hiring(100, 30));
      yield* Discovery.runOnce(ReadX.readX);
      return { few, after: yield* Discovery.sourceRow('x') };
    }).pipe(
      Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), undefined, { ...Jobs.noSources(), x })),
    ),
  );
  expect(result.few.dayReads).toBe(3);
  expect(x.searches.map((search) => search.maxResults)).toEqual([12, 11]);
  expect(result.after.dayReads).toBe(50);
});

test('without its token X is off: it searches nothing and the source says it is not available', async () => {
  const x = Jobs.fakeX(false);
  x.setPosts(hiring(0, 5));
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.prefer({ titleWords: ['frontend engineer'] });
      yield* Discovery.runOnce(ReadX.readX);
      return { row: yield* Discovery.sourceRow('x'), jobs: (yield* Discovery.stored).jobs };
    }).pipe(
      Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), undefined, { ...Jobs.noSources(), x })),
    ),
  );
  expect(x.searches).toEqual([]);
  expect(result.row).toMatchObject({ available: false, dayReads: 0 });
  expect(result.jobs).toEqual([]);
});

test('Hacker News reads the new top-level comments once, keeps those whose title suits, and links each to its comment', async () => {
  const hn = Jobs.fakeHackerNews();
  hn.setThread(thread);
  hn.setComments([
    comment('1001', Fixtures.hnCommentHtml.severalTitles, 1),
    comment('1002', Fixtures.hnCommentHtml.onsite, 2),
    comment('1003', Fixtures.hnCommentHtml.seeking, 3),
    comment('1004', Fixtures.hnCommentHtml.noFields, 4),
  ]);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.prefer({ titleWords: ['frontend engineer'], excludedWords: ['seeking'] });
      yield* Discovery.runOnce(ReadHn.readHackerNews);
      const first = (yield* Discovery.stored).jobs;
      hn.setComments([
        comment('1001', Fixtures.hnCommentHtml.severalTitles, 1),
        comment('1005', Fixtures.hnCommentHtml.linkInLine, 60),
      ]);
      yield* Discovery.runOnce(ReadHn.readHackerNews);
      return {
        first,
        second: (yield* Discovery.stored).jobs,
        row: yield* Discovery.sourceRow('hn'),
      };
    }).pipe(
      Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), undefined, { ...Jobs.noSources(), hn })),
    ),
  );
  expect(result.first.map((job) => [job.postingKey, job.company, job.title]).toSorted()).toEqual([
    ['hn:1001', 'Ottermile', 'Senior Frontend Engineer'],
    [
      'hn:1004',
      'poster1004',
      'We are hiring a senior frontend engineer to join our tiny team in Oslo!',
    ],
  ]);
  const ottermile = result.first.find((job) => job.postingKey === 'hn:1001');
  expect(ottermile).toMatchObject({
    source: 'link',
    foundBy: 'hn',
    url: 'https://news.ycombinator.com/item?id=1001',
    workplace: 'Remote',
    place: 'REMOTE (US & EU)',
  });
  expect(ottermile?.posting).toStartWith('Apply: jobs@ottermile.example');
  expect(result.second.map((job) => job.postingKey).toSorted()).toEqual([
    'hn:1001',
    'hn:1004',
    'hn:1005',
  ]);
  expect(result.row.cursor).toBe(`899:${thread.createdAt + 3600}`);
  expect(hn.requests.count).toBe(4);
});

test('one posting found by the catalog, Hacker News, X and a watched board shows once', async () => {
  const boards = Jobs.fakeBoards();
  const quill = 'https://jobs.ashbyhq.com/quillfeather';
  const posting = {
    id: '5f1c2d3e',
    title: 'Senior Frontend Engineer',
    place: 'Oslo, Norway',
    html: '<p>Own the booking UI.</p>',
  };
  boards.answer(quill, Fixtures.ashbyJson('quillfeather', [posting]));
  boards.answer(
    'https://jobs.lever.co/ottermile',
    Fixtures.leverJson('ottermile', [
      {
        id: 'aa11',
        title: 'Senior Frontend Engineer',
        place: 'Remote',
        html: '<p>Rivers.</p>',
        remote: true,
      },
    ]),
  );
  const hn = Jobs.fakeHackerNews();
  hn.setThread(thread);
  hn.setComments([
    comment('2001', Fixtures.hnCommentHtml.piped, 1),
    comment('2002', Fixtures.hnCommentHtml.severalTitles, 2),
  ]);
  const x = Jobs.fakeX();
  x.setPosts([
    post(1, 'Quillfeather is hiring a Senior Frontend Engineer in Oslo! https://t.co/q', [
      `${quill}/5f1c2d3e`,
    ]),
  ]);
  const catalog = Catalog.catalogOf(
    'ashby\tquillfeather\tQuillfeather\nlever\tottermile\tOttermile',
  );
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.prefer({
        titleWords: ['frontend engineer'],
        places: ['Oslo'],
        remote: true,
      });
      yield* Discovery.runOnce(ReadHn.readHackerNews);
      yield* Discovery.runOnce(ReadCatalog.readCatalog);
      yield* Discovery.runOnce(ReadX.readX);
      const before = (yield* Discovery.stored).jobs;
      yield* Discovery.act(addCompanyServer, {
        id: 'c1',
        name: 'Quillfeather',
        boardUrl: quill,
        at: Discovery.nextAt(),
      });
      yield* JobRunnerServer.runDueJobs([PullBoards.pullBoards]);
      return { before, after: (yield* Discovery.stored).jobs };
    }).pipe(Effect.provide(Jobs.JobsTest(boards, undefined, { hn, x, catalog }))),
  );
  // Hacker News found both first: the Quillfeather comment by its board link, Ottermile by name.
  expect(result.before.map((job) => [job.foundBy, job.postingKey]).toSorted()).toEqual([
    ['hn', 'ashby:quillfeather:5f1c2d3e'],
    ['hn', 'hn:2002'],
  ]);
  expect(x.billed.count).toBe(1);
  expect(boards.reads.get('ashby:quillfeather')).toBe(3);
  expect(result.after).toHaveLength(2);
  expect(
    result.after.filter((job) => job.postingKey === 'ashby:quillfeather:5f1c2d3e'),
  ).toHaveLength(1);
});

test('an X post that links to a posting becomes that posting, read from its board, with the post named', async () => {
  const boards = Jobs.fakeBoards();
  boards.answer(
    'https://jobs.lever.co/ottermile',
    Fixtures.leverJson('ottermile', [
      {
        id: 'aa11',
        title: 'Senior Frontend Engineer',
        place: 'Remote',
        html: '<p>Rivers.</p>',
        remote: true,
      },
    ]),
  );
  const x = Jobs.fakeX();
  x.setPosts([post(1, 'Join us! https://t.co/a', ['https://jobs.lever.co/ottermile/aa11'])]);
  const catalog = Catalog.catalogOf('lever\tottermile\tOttermile Maps');
  const jobs = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.prefer({ titleWords: ['frontend engineer'] });
      yield* Discovery.runOnce(ReadX.readX);
      return (yield* Discovery.stored).jobs;
    }).pipe(Effect.provide(Jobs.JobsTest(boards, undefined, { ...Jobs.noSources(), x, catalog }))),
  );
  expect(jobs).toHaveLength(1);
  expect(jobs[0]).toMatchObject({
    source: 'link',
    foundBy: 'x',
    postingKey: 'lever:ottermile:aa11',
    company: 'Ottermile Maps',
    title: 'Senior Frontend Engineer',
    url: 'https://jobs.lever.co/ottermile/aa11',
  });
  expect(jobs[0]?.posting).toStartWith(
    `Shared by @poster1 on X: https://x.com/poster1/status/${post(1, '').id}`,
  );
});

test('a failed X search does not advance lastReadAt, so a stale cursor still expires past 6 days', async () => {
  const x = Jobs.fakeX();
  const staleAt = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* Discovery.prefer({ titleWords: ['frontend engineer'] });
      const initial = yield* Discovery.sourceRow('x');
      yield* Sources2.saveSource(db, {
        ...initial,
        cursor: '1900000000000000001',
        lastReadAt: staleAt,
      });
      // Transient failure while cursor is already expired must not refresh lastReadAt.
      x.fail('no-answer');
      yield* Discovery.runOnce(ReadX.readX, 'stale-fail');
      const afterFail = yield* Discovery.sourceRow('x');
      // Next run recovers and must omit the expired since_id.
      x.fail();
      x.setPosts([]);
      yield* Discovery.runOnce(ReadX.readX, 'stale-recover');
      const afterRecover = yield* Discovery.sourceRow('x');
      return { afterFail, afterRecover };
    }).pipe(
      Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), undefined, { ...Jobs.noSources(), x })),
    ),
  );
  expect(result.afterFail.lastReadAt?.getTime()).toBe(staleAt.getTime());
  expect(result.afterFail.problem).toBe('no-answer');
  expect(x.searches.map((search) => search.sinceId)).toEqual(['', '']);
  expect(result.afterRecover.cursor).toBe('');
  expect(result.afterRecover.problem).toBe('');
});
