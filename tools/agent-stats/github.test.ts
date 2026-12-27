import { expect, test } from 'bun:test';

import * as Fixtures from '@tools/agent-stats/fixtures';
import * as Github from '@tools/agent-stats/github';
import type { Search } from '@tools/agent-stats/github';

test('GitHub attribution counts each agent by month from its first match, and a later run reads only open months', async () => {
  const first = Fixtures.fakeSearch(Fixtures.github);
  const read = await Github.readGithub(first.search, 'octo', Fixtures.asOf);
  expect(Github.isGithubCache(read.cache)).toBe(true);
  expect(Github.isGithubCache({ version: 1, queries: { old: { months: [] } } })).toBe(false);
  expect(read.stats.agents).toEqual([
    {
      agent: 'claude-code',
      commits: 30,
      pullRequests: 4,
      firstCommit: '2026-10-05',
      firstPullRequest: '2026-11-20',
      months: [
        { month: '2026-10', commits: 10, pullRequests: 0 },
        { month: '2026-11', commits: 15, pullRequests: 3 },
        { month: '2026-12', commits: 5, pullRequests: 1 },
      ],
    },
  ]);
  expect(first.queries).toContain(`${Fixtures.claudeCommits} author-date:2026-10-01..2026-10-31`);
  expect(first.queries.filter((query) => query.startsWith('oldest'))).toHaveLength(4);
  // The next day: October and November are complete, so only December is read again.
  const next = Fixtures.fakeSearch(Fixtures.github);
  await Github.readGithub(next.search, 'octo', '2026-12-09T20:00:00.000Z', read.cache);
  expect(next.queries).toEqual([
    `${Fixtures.claudeCommits} author-date:2026-12-01..2026-12-31`,
    `${Github.queryOf('octo', 'pullRequests', ['"generated with claude code"'])} created:2026-12-01..2026-12-31`,
    // An agent with no match yet is looked for once each run.
    `oldest ${Github.queryOf('octo', 'commits', ['"co-authored-by: codex"', '"co-authored-by: openai codex"'])}`,
    `oldest ${Github.queryOf('octo', 'commits', ['"co-authored-by: antigravity"'])}`,
  ]);
});

test('a month stays open for three days after its end', () => {
  expect(Github.monthComplete('2026-11', '2026-12-02T23:00:00.000Z')).toBe(false);
  expect(Github.monthComplete('2026-11', '2026-12-04T00:00:00.000Z')).toBe(true);
});

test('searches wait their turn, and a refusal of the rate limit waits longer before it tries again', async () => {
  let clock = 0;
  const waits: number[] = [];
  let refusals = 1;
  const search = Github.paced(
    () => {
      if (refusals > 0) {
        refusals -= 1;
        return Promise.reject(new Github.RateLimitedError('secondary rate limit'));
      }
      return Promise.resolve({ total: 1, first: '' });
    },
    {
      now: () => clock,
      sleep: (ms) => {
        waits.push(ms);
        clock += ms;
        return Promise.resolve();
      },
    },
    { gapMs: 7000, backoffMs: 60_000, tries: 2 },
  );
  await search('commits', 'a', false);
  await search('commits', 'b', false);
  // The refusal waited 60 s, past the gap of the retry; the next search waited its gap.
  expect(waits).toEqual([60_000, 7000]);
  expect(search.calls()).toBe(3);
  refusals = 5;
  await expect(search('commits', 'c', false)).rejects.toThrow('secondary rate limit');
});

test('a month whose search GitHub cut short is read again the next day, not kept as complete', async () => {
  const queries: string[] = [];
  const search: Search = (_kind, query, oldest) => {
    queries.push(query);
    if (oldest) {
      return Promise.resolve({
        total: 3,
        first: query.startsWith(Fixtures.claudeCommits) ? '2026-10-05' : '',
      });
    }
    return Promise.resolve({ total: 3, first: '', incomplete: query.includes('2026-10-01') });
  };
  const first = await Github.readGithub(search, 'octo', Fixtures.asOf);
  queries.length = 0;
  await Github.readGithub(search, 'octo', '2026-12-09T20:00:00.000Z', first.cache);
  expect(queries).toContain(`${Fixtures.claudeCommits} author-date:2026-10-01..2026-10-31`);
  expect(queries).not.toContain(`${Fixtures.claudeCommits} author-date:2026-11-01..2026-11-30`);
});

test('only a rate limit waits and tries again; another 403, such as SAML, is an error', () => {
  expect(Github.isRateLimit('gh: API rate limit exceeded for user ID 1. (HTTP 403)')).toBe(true);
  expect(Github.isRateLimit('You have exceeded a secondary rate limit (HTTP 403)')).toBe(true);
  expect(Github.isRateLimit('HTTP 429: Too Many Requests')).toBe(true);
  expect(
    Github.isRateLimit('Resource protected by organization SAML enforcement. (HTTP 403)'),
  ).toBe(false);
});
