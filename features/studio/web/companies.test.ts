import { expect, test } from 'bun:test';

import * as Browse from '@features/studio/model/companies-expand';
import * as Screen from '@features/studio/model/companies-screen';
import { CompaniesScreen } from '@features/studio/web/companies';
import type { CompanySummary } from '@repo/jobs/types/studio-query';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

function company(id: string): CompanySummary {
  return {
    id,
    name: id,
    domain: '',
    careers: '',
    board: null,
    watched: false,
    watch: null,
    metadata: null,
    summary: null,
    jobCount: 0,
    fitCount: 0,
    bestFit: null,
  };
}

test('sends keywords and place through indexed FTS with a server cursor', () => {
  expect(
    Browse.openingsQueryOf(
      {
        keywords: '  engineer ',
        place: ' Oslo ',
        workplace: 'Remote',
        posted: '7d',
        openingSort: 'pay:desc',
        hasPay: true,
        softwareOnly: false,
      },
      'next',
    ),
  ).toEqual({
    q: 'engineer Oslo',
    workplace: 'Remote',
    posted: '7d',
    sort: 'pay',
    dir: 'desc',
    cursor: 'next',
    pageSize: 25,
    hasPay: true,
    softwareOnly: false,
  });
});

test('switches views without discarding the other view’s URL filters', () => {
  const props = {
    q: 'Robotics',
    size: 'startup',
    watched: 'yes',
    keywords: 'Engineer',
    hasPay: 'true',
  };
  const href = Browse.browseHref(props, { view: 'jobs' });
  const search = new URL(href, 'https://studio.example').searchParams;
  expect(Object.fromEntries(search)).toEqual({ ...props, view: 'jobs' });
  expect(Browse.filterCount(Browse.browseFilters({ ...props, view: 'jobs' }))).toBe(2);
});

test('invalid company URL filters fall back to supported defaults', () => {
  expect(
    Browse.browseFilters({ view: 'unknown', watched: 'maybe', sort: 'name', dir: 'wrong' }),
  ).toMatchObject({ view: 'companies', watched: '', sort: 'name', dir: 'asc' });
});

test('appends companies once, keeps loaded rows on failure, and rejects another query’s response', () =>
  Effect.gen(function* () {
    const props = { q: 'Robotics', pulseVersion: 0 };
    const story = yield* Story.make(CompaniesScreen, props);
    const key = Browse.currentReadKey(Browse.browseFilters(props), 0, 0, false);
    const { CompaniesRead, LoadMoreCompanies } = Screen.Message;
    const first = { companies: [company('a'), company('b')], total: 3, nextCursor: 'b' };
    const second = { companies: [company('b'), company('c')], total: 3, nextCursor: null };

    story
      .send(CompaniesRead({ key, cursor: null, page: first, problem: '' }))
      .send(LoadMoreCompanies());
    expect(story.model.directoryLoad?.cursor).toBe('b');
    story.send(CompaniesRead({ key: 'stale', cursor: 'b', page: second, problem: '' }));
    expect(story.model.directory?.companies).toHaveLength(2);
    story.send(CompaniesRead({ key, cursor: 'b', page: null, problem: 'Failed' }));
    expect(story.model.directory?.companies).toHaveLength(2);
    expect(story.model.directoryLoad).toBeNull();
    story
      .send(LoadMoreCompanies())
      .send(CompaniesRead({ key, cursor: 'b', page: second, problem: '' }));
    expect(story.model.directory?.companies.map((row) => row.id)).toEqual(['a', 'b', 'c']);
    expect(story.model.directory?.nextCursor).toBeNull();
  }).pipe(Effect.scoped, Effect.runSync));

test('deduplicates indexed openings by board and posting together', () => {
  const first = { boardId: 'ashby:maps', id: '123' };
  const second = { boardId: 'ashby:rail', id: '123' };
  expect(Browse.appendUnique([first], [first, second], Browse.openingKey)).toEqual([first, second]);
});

const mockRead = () => Effect.succeed('page');
const mockReceived = (result: {
  key: string;
  cursor: string | null;
  page: string | null;
  problem: string;
}) => result;

test('pageReads skips page 1 when the current key is already loaded and only runs active cursor loads', () => {
  const initial = Browse.pageReads('list', 'k1', false, null, mockRead, mockReceived, () => 'err');
  expect(initial.map((sub) => sub.key)).toEqual(['list:"k1",null']);

  const idleLoaded = Browse.pageReads(
    'list',
    'k1',
    true,
    null,
    mockRead,
    mockReceived,
    () => 'err',
  );
  expect(idleLoaded).toEqual([]);

  const cursorOnly = Browse.pageReads(
    'list',
    'k1',
    true,
    { key: 'k1', cursor: 'c2' },
    mockRead,
    mockReceived,
    () => 'err',
  );
  expect(cursorOnly.map((sub) => sub.key)).toEqual(['list-more:"k1","c2"']);
});

test('matchKeyOf includes pulse and revision and MatchesRead ignores stale match keys', () =>
  Effect.gen(function* () {
    const props = { keywords: 'Kubernetes', pulseVersion: 1 };
    const filters = Browse.browseFilters(props);
    const key1 = Screen.matchKeyOf(filters, 1, 0);
    const key2 = Screen.matchKeyOf(filters, 2, 0);
    const keyRev = Screen.matchKeyOf(filters, 1, 1);
    expect(key1).not.toBe(key2);
    expect(key1).not.toBe(keyRev);

    const story = yield* Story.make(CompaniesScreen, props);
    const payload = {
      indexedBoards: 1,
      indexedOpenings: 1,
      indexedSweOpenings: 1,
      totalMatchingOpenings: 0,
      indexedBoardIds: [],
      matches: [],
    };
    story.send(Screen.Message.MatchesRead({ key: key2, result: payload }));
    expect(story.model.matchesKey).toBe('');
    story.send(Screen.Message.MatchesRead({ key: key1, result: payload }));
    expect(story.model.matchesKey).toBe(key1);
  }).pipe(Effect.scoped, Effect.runSync));
