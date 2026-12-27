import { expect, test } from 'bun:test';

import * as Fixtures from '@tools/agent-stats/fixtures';
import * as RawLogs from '@tools/agent-stats/raw-logs';
import * as Usage from '@tools/agent-stats/usage';

test("T3 Code's usage adds the machines only per agent, with the tab's total, and leaves out pi", () => {
  const reads = [
    Usage.readUsageSummary(Fixtures.spark, 'DGX Spark'),
    Usage.readUsageSummary(Fixtures.mini, 'Mac mini'),
  ];
  Usage.checkDistinctHosts(reads);
  const usage = Usage.usageStatsOf(
    Usage.mergedUsage(Usage.emptyUsageCache, reads),
    Fixtures.asOf,
    '2026-12-08',
  );
  const claude = usage.agents.find((item) => item.agent === 'claude-code');
  // Reasoning is part of output, so the total leaves it out, as the tab does.
  expect(claude?.last90Days).toEqual({
    total: 3333,
    uncachedInput: 0,
    cachedInput: 3300,
    cacheCreation: 0,
    output: 33,
    reasoning: 99,
    costUsd: 3.75,
  });
  expect(usage.agents.map((item) => item.agent)).toEqual(['claude-code', 'codex']);
  expect(
    usage.machines.map((machine) => [
      machine.label,
      machine.agents.map((item) => item.tokens.total),
    ]),
  ).toEqual(
    expect.arrayContaining([
      ['DGX Spark', [3030, 505]],
      ['Mac mini', [303]],
    ]),
  );
  expect(usage.since).toBe('2026-09-10');
  expect(JSON.stringify(usage)).not.toMatch(/host-|someone/u);
});

test('two machines that report one host stop the read, so no session counts twice', () => {
  expect(() =>
    Usage.checkDistinctHosts([
      Usage.readUsageSummary(Fixtures.spark, 'DGX Spark'),
      Usage.readUsageSummary(Fixtures.spark, 'Again'),
    ]),
  ).toThrow('both report the host host-spark');
});

test('a summary that lacks a field stops with a plain message', () => {
  const broken = Fixtures.spark.replace('"cachedInputTokens"', '"cachedTokens"');
  expect(() => Usage.readUsageSummary(broken, 'DGX Spark')).toThrow(
    "T3 Code's usage summary has no buckets[0].totals.cachedInputTokens. Its format changed",
  );
});

test('the cache keeps days past the summary window, so all time grows past 90 days', () => {
  const old = Fixtures.usageSummary('host-spark', [
    {
      since: '2026-06-01',
      until: '2026-08-30',
      buckets: [{ day: '2026-06-02', provider: 'claude', cached: 7000, output: 0 }],
    },
  ]);
  const cache = Usage.mergedUsage(
    Usage.mergedUsage(Usage.emptyUsageCache, [Usage.readUsageSummary(old, 'DGX Spark')]),
    [Usage.readUsageSummary(Fixtures.spark, 'DGX Spark')],
  );
  const claude = Usage.usageStatsOf(cache, Fixtures.asOf, '2026-12-08').agents.find(
    (item) => item.agent === 'claude-code',
  );
  expect(claude?.allTime.total).toBe(10_030);
  expect(claude?.last90Days.total).toBe(3030);
  expect(claude?.since).toBe('2026-06-02');
  expect(claude?.months.map((month) => month.month)).toEqual(['2026-06', '2026-12']);
});

test('the raw logs count a streamed response once, and a repeated Codex total once', () => {
  const claude = [
    JSON.stringify({
      type: 'assistant',
      timestamp: '2026-12-08T10:00:00Z',
      requestId: 'r1',
      message: {
        id: 'm1',
        content: 'secret',
        usage: {
          input_tokens: 2,
          cache_read_input_tokens: 100,
          cache_creation_input_tokens: 10,
          output_tokens: 5,
        },
      },
    }),
    JSON.stringify({
      type: 'assistant',
      timestamp: '2026-12-08T10:00:01Z',
      requestId: 'r1',
      message: {
        id: 'm1',
        content: 'secret',
        usage: {
          input_tokens: 2,
          cache_read_input_tokens: 100,
          cache_creation_input_tokens: 10,
          output_tokens: 5,
        },
      },
    }),
    JSON.stringify({ type: 'user', message: { content: 'a prompt' } }),
  ].join('\n');
  const counted = RawLogs.claudeResponses(claude, 'UTC', new Set());
  expect(counted).toHaveLength(1);
  expect(counted[0]?.tokens.total).toBe(117);
  const codex = RawLogs.codexResponses(
    [Fixtures.codexEvent(53), Fixtures.codexEvent(53), Fixtures.codexEvent(106)].join('\n'),
    'UTC',
  );
  expect(codex.map((item) => item.tokens)).toEqual([
    {
      total: 53,
      uncachedInput: 10,
      cachedInput: 40,
      cacheCreation: 0,
      output: 3,
      reasoning: 1,
      costUsd: 0,
    },
    {
      total: 53,
      uncachedInput: 10,
      cachedInput: 40,
      cacheCreation: 0,
      output: 3,
      reasoning: 1,
      costUsd: 0,
    },
  ]);
});

test('a machine whose hosts change stays one machine in the cache, so no day counts twice', () => {
  const before = Fixtures.usageSummary('host-mini', [
    {
      since: '2026-09-10',
      until: '2026-12-07',
      buckets: [{ day: '2026-12-07', provider: 'claude', cached: 100, output: 0 }],
    },
  ]);
  // The next read reports a second host ID too, as after an upgrade of T3 Code.
  const after = Fixtures.usageSummary('host-mini-2', [
    {
      since: '2026-09-10',
      until: '2026-12-08',
      buckets: [{ day: '2026-12-07', provider: 'claude', cached: 100, output: 0 }],
    },
  ]);
  const read = Usage.readUsageSummary(after, 'Mac mini');
  const both = { ...read, hostIds: ['host-mini', 'host-mini-2'] };
  const cache = Usage.mergedUsage(
    Usage.mergedUsage(Usage.emptyUsageCache, [Usage.readUsageSummary(before, 'Mac mini')]),
    [both],
  );
  expect(Object.keys(cache.machines)).toHaveLength(1);
  const usage = Usage.usageStatsOf(cache, Fixtures.asOf, '2026-12-08');
  expect(usage.agents[0]?.allTime.total).toBe(100);
  // A machine renamed but with the same host is one machine too.
  const renamed = Usage.mergedUsage(cache, [{ ...both, label: 'Mini' }]);
  expect(Object.keys(renamed.machines)).toHaveLength(1);
});

test('malformed machine caches are rebuilt while intact machine history survives', () => {
  const good = Usage.mergedUsage(Usage.emptyUsageCache, [
    Usage.readUsageSummary(Fixtures.spark, 'DGX Spark'),
  ]);
  expect(Usage.usageCacheOf(good)).toEqual(good);
  for (const machines of [undefined, null, [], { test: { hosts: [1] } }]) {
    expect(Usage.usageCacheOf({ version: 2, machines })).toEqual(Usage.emptyUsageCache);
  }
});
