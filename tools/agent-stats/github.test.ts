import { expect, test } from 'bun:test';

import { asOf, claudeCommits, fakeSearch, github } from '@tools/agent-stats/fixtures';
import {
  RateLimitedError,
  monthComplete,
  paced,
  queryOf,
  readGithub,
} from '@tools/agent-stats/github';

test('GitHub attribution counts each agent by month from its first match, and a later run reads only open months', async () => {
  const first = fakeSearch(github);
  const read = await readGithub(first.search, 'octo', asOf);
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
  expect(first.queries).toContain(`${claudeCommits} author-date:2026-10-01..2026-10-31`);
  expect(first.queries.filter((query) => query.startsWith('oldest'))).toHaveLength(4);
  // The next day: October and November are complete, so only December is read again.
  const next = fakeSearch(github);
  await readGithub(next.search, 'octo', '2026-12-09T20:00:00.000Z', read.cache);
  expect(next.queries).toEqual([
    `${claudeCommits} author-date:2026-12-01..2026-12-31`,
    `${queryOf('octo', 'pullRequests', ['"generated with claude code"'])} created:2026-12-01..2026-12-31`,
    // An agent with no match yet is looked for once each run.
    `oldest ${queryOf('octo', 'commits', ['"co-authored-by: codex"', '"co-authored-by: openai codex"'])}`,
    `oldest ${queryOf('octo', 'commits', ['"co-authored-by: antigravity"', '"co-authored-by: gemini"'])}`,
  ]);
});

test('a month stays open for three days after its end', () => {
  expect(monthComplete('2026-11', '2026-12-02T23:00:00.000Z')).toBe(false);
  expect(monthComplete('2026-11', '2026-12-04T00:00:00.000Z')).toBe(true);
});

test('searches wait their turn, and a refusal of the rate limit waits longer before it tries again', async () => {
  let clock = 0;
  const waits: Array<number> = [];
  let refusals = 1;
  const search = paced(
    () => {
      if (refusals > 0) {
        refusals -= 1;
        return Promise.reject(new RateLimitedError('secondary rate limit'));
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
  expect(search('commits', 'c', false)).rejects.toThrow('secondary rate limit');
});
