import { expect, test } from 'bun:test';

import * as AgentStats from '@repo/bank/contract/agent-stats';
import { readAgentStats } from '@repo/bank/contract/agent-stats-check';
import * as AgentStatsFacts from '@repo/bank/contract/agent-stats-facts';
import * as AgentStatsTest from '@repo/bank/testing/agent-stats';

const now = Date.parse('2026-12-08T20:05:00.000Z');

type Json = Readonly<globalThis.Record<string, unknown>> | ReadonlyArray<unknown>;

const isJson = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** A copy of the document with the value at `path`, such as `t3.agents.0.runs`, changed by `change`. */
function changed(path: string, change: (old: unknown) => unknown): unknown {
  const root: unknown = structuredClone(AgentStatsTest.statsDocument());
  const keys = path.split('.');
  let node: unknown = root;
  for (const key of keys.slice(0, -1)) {
    node = isJson(node) ? Reflect.get(node, key) : undefined;
  }
  const last = keys.at(-1) ?? '';
  if (isJson(node)) {
    Reflect.set(node, last, change(Reflect.get(node, last)));
  }
  return root;
}

const problemOf = (value: unknown) => {
  const read = readAgentStats(value, now);
  return 'problem' in read ? read.problem : null;
};

const set = (path: string, value: unknown) => changed(path, () => value);
const plus = (path: string, by: number) =>
  changed(path, (old) => (typeof old === 'number' ? old + by : old));

test('a whole document reads as itself', () => {
  expect(readAgentStats(structuredClone(AgentStatsTest.statsDocument()), now)).toEqual({
    document: AgentStatsTest.statsDocument(),
  });
});

test('a source left out reads as null, and the merge keeps the source of the last upload', () => {
  const later = {
    ...AgentStatsTest.statsDocument(),
    asOf: '2026-12-08T20:04:00.000Z',
    github: null,
  };
  const read = readAgentStats(later, now);
  expect('document' in read && read.document.github).toBeNull();
  if ('document' in read) {
    const merged = AgentStats.mergedAgentStats(AgentStatsTest.statsDocument(), read.document);
    expect(merged.github).toEqual(AgentStatsTest.statsDocument().github);
    expect(merged.asOf).toBe('2026-12-08T20:04:00.000Z');
    // A late repeat of an older upload never turns the numbers back.
    expect(
      AgentStats.mergedAgentStats(
        merged,
        AgentStatsTest.statsDocument('2026-12-07T20:00:00.000Z', 0.5),
      ).t3,
    ).toEqual(AgentStatsTest.statsDocument().t3);
  }
});

test('the check refuses each kind of bad document, and names the field', () => {
  const machine = AgentStatsTest.statsDocument().usage?.machines[0];
  const cases: [string, unknown, string][] = [
    ['not an object', [], 'document is not an object.'],
    ['another version', set('version', 2), 'document.version is not 1.'],
    ['an extra field', set('prompt', 'hi'), 'document.prompt is not a field'],
    ['a source that is not one', set('usage', undefined), 'usage is not an object.'],
    ['a future asOf', set('asOf', '2026-12-09T20:00:00.000Z'), 'document.asOf'],
    ['an old asOf', set('asOf', '2026-10-01T20:00:00.000Z'), 'document.asOf'],
    [
      'a negative count',
      set('github.agents.0.commits', -1),
      'github.agents[0].commits is not a whole number',
    ],
    [
      'an absurd count',
      set('t3.agents.0.runs', 50_000_000),
      't3.agents[0].runs is not a whole number',
    ],
    [
      'a fraction of a run',
      set('t3.last30Days.runs', 1.5),
      't3.last30Days.runs is not a whole number',
    ],
    ['an unknown agent', set('t3.agents.1.agent', 'qwen'), 't3.agents[1].agent'],
    ['an agent twice', set('t3.agents.1.agent', 'claude-code'), 'names an agent twice'],
    ['months that do not add up', plus('github.agents.0.months.0.commits', 1), 'do not add up'],
    ['a total that is not the sum', plus('t3.total.runs', 1), 't3.total.runs is not the sum'],
    ['more merged than opened', set('t3.agents.0.merged', 10_000), 'merged'],
    [
      'an impossible February day',
      set('t3.agents.0.lastUse', '2026-02-30'),
      'lastUse is not a day',
    ],
    ['an impossible April day', set('t3.agents.0.lastUse', '2026-04-31'), 'lastUse is not a day'],
    ['an impossible time date', set('asOf', '2026-11-31T12:00:00.000Z'), 'asOf is not a time'],
    ['a day after the document', set('t3.agents.0.lastUse', '2026-12-09'), 'lastUse is not a day'],
    [
      'tokens that are not the sum of their parts',
      plus('usage.agents.0.last90Days.output', 1),
      'last90Days.total is not uncached input',
    ],
    [
      'two machines of one host',
      set('usage.machines.1', { ...machine, label: 'Again' }),
      'counts a host that another machine counts already',
    ],
    [
      'a path where a host hash goes',
      set('usage.machines.0.host', '/home/someone'),
      'is not a hash',
    ],
    [
      'a window longer than all time',
      set('usage.agents.0.last90Days', AgentStatsTest.tokensOf(9e14)),
      'is more than the tokens of all time',
    ],
  ];
  for (const [name, change, problem] of cases) {
    expect(problemOf(change) ?? '', name).toContain(problem);
  }
});

test('the facts name their own measure, source and start, and add no count across sources', () => {
  expect(
    AgentStatsFacts.statsFactsOf(AgentStatsTest.statsDocument()).map((fact) => fact.text),
  ).toEqual([
    'Using Claude Code since August 2025',
    'Co-authored 1,200 commits with Claude Code on GitHub since August 2025',
    'Opened 300 pull requests written with Claude Code on GitHub since September 2025',
    'Ran 2,000 Claude Code agent runs across 200 threads in T3 Code since October 2026',
    'Ran 300 Codex agent runs across 100 threads in T3 Code since November 2026',
    'Ran 2,300 agent runs with Claude Code and Codex in T3 Code since October 2026, up to 9 at once',
    'Logged 280 hours of agent run time in T3 Code since October 2026, summed over runs that overlap',
    'Linked 90 pull requests to T3 Code agent threads since October 2026, 65 of them merged',
    'Ran 900 agent runs in T3 Code in the 30 days to December 8, 2026',
    'Used 23.0B tokens with Claude Code and Codex in the last 90 days, as T3 Code measures it',
    'Used 20.0B tokens with Claude Code in the last 90 days, as T3 Code measures it',
    'Used 3.0B tokens with Codex in the last 90 days, as T3 Code measures it',
  ]);
});

test('a count under ten writes no fact, and all time waits until its days reach past the window', () => {
  const keys = AgentStatsFacts.statsFactsOf(AgentStatsTest.statsDocument()).map((fact) => fact.key);
  // Four Codex commits make no fact.
  expect(keys.some((key) => key.endsWith('-codex') && key.startsWith('github'))).toBe(false);
  expect(keys).not.toContain('usage-tokens-all-time');
  const older = AgentStatsTest.statsDocument();
  const usage = older.usage
    ? {
        ...older.usage,
        agents: older.usage.agents.map((item) => ({
          ...item,
          since: '2026-06-01',
          allTime: AgentStatsTest.tokensOf(40e9),
        })),
      }
    : null;
  const facts = AgentStatsFacts.statsFactsOf({ ...older, usage });
  expect(facts.find((fact) => fact.key === 'usage-tokens-all-time')?.text).toBe(
    'Used 80.0B tokens with Claude Code and Codex since June 2026, as T3 Code measures it',
  );
});

test('tokens round down, so a fact never says more than was used', () => {
  expect(AgentStatsFacts.tokenText(52_799_999_999)).toBe('52.7B');
  expect(AgentStatsFacts.tokenText(1_000_000_000)).toBe('1.0B');
  expect(AgentStatsFacts.tokenText(830_900_000)).toBe('830M');
  expect(AgentStatsFacts.tokenText(12_345)).toBe('12,345');
});

test('a refresh keeps the shape of each fact, so a line that quoted it can follow it', () => {
  const today = AgentStatsFacts.statsFactsOf(AgentStatsTest.statsDocument());
  const tomorrow = AgentStatsFacts.statsFactsOf(
    AgentStatsTest.statsDocument('2026-12-09T20:00:00.000Z', 1.1),
  );
  expect(today.map((fact) => fact.key)).toEqual(tomorrow.map((fact) => fact.key));
  for (const [index, fact] of today.entries()) {
    const next = tomorrow[index];
    expect(AgentStatsFacts.statsShapeOf(fact.text)).toBe(
      AgentStatsFacts.statsShapeOf(next?.text ?? ''),
    );
  }
  expect(today[3]?.text).not.toBe(tomorrow[3]?.text);
  // A different measure has a different shape.
  expect(AgentStatsFacts.statsShapeOf(today[3]?.text ?? '')).not.toBe(
    AgentStatsFacts.statsShapeOf(today[4]?.text ?? ''),
  );
});

test('lifetime usage keeps an agent that had no tokens in the recent window', () => {
  const document = AgentStatsTest.statsDocument();
  if (!document.usage) {
    throw new Error('The usage fixture is missing.');
  }
  const agents = document.usage.agents.map((agent) => ({
    ...agent,
    since: agent.agent === 'codex' ? '2026-04-01' : '2026-08-01',
    last90Days: agent.agent === 'codex' ? AgentStatsTest.tokensOf(0) : agent.last90Days,
    allTime: AgentStatsTest.tokensOf(40e9),
  }));
  const facts = AgentStatsFacts.statsFactsOf({ ...document, usage: { ...document.usage, agents } });
  expect(facts.find(({ key }) => key === 'usage-tokens-90-days')?.text).toBe(
    'Used 20.0B tokens with Claude Code in the last 90 days, as T3 Code measures it',
  );
  expect(facts.find(({ key }) => key === 'usage-tokens-all-time')?.text).toBe(
    'Used 80.0B tokens with Claude Code and Codex since April 2026, as T3 Code measures it',
  );
});
