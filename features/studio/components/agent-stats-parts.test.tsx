import { expect, test } from 'bun:test';

import { AgentStatsPanel } from '@features/studio/components/agent-stats-parts';
import { FactList } from '@features/studio/components/fact-list';
import {
  HiddenLinesNotice,
  hiddenLinesLabel,
  hiddenLinesOf,
} from '@features/studio/components/resume-hidden';
import type { AgentStats } from '@repo/bank/contract/agent-stats';
import { statsFactsOf } from '@repo/bank/contract/agent-stats-facts';
import type { Fact } from '@repo/bank/contract/bank';
import { bankTree } from '@repo/bank/contract/tree';
import { bankClient } from '@repo/bank/runtime/client';
import { statsDocument } from '@repo/bank/testing/agent-stats';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';

const asOf = '2026-12-08T20:00:00.000Z';
const stats: AgentStats = {
  id: 'agent-stats',
  asOf,
  document: statsDocument(asOf),
  updatedAt: asOf,
};

const render = (node: () => React.ReactElement) =>
  renderLive(
    node,
    poolState({ lastSyncId: 1, tables: {}, groups: ['org:org-test'] }),
    bankClient.localChanges,
    bankClient.contract,
  );

test('the panel shows the day of the stats, the split of tokens and the cost, and no flag while they are fresh', async () => {
  const live = await render(() => (
    <AgentStatsPanel stats={stats} now={Date.parse('2026-12-10T09:00:00.000Z')} />
  ));
  const text = live.container.textContent ?? '';
  expect(text).toContain('Stats as of December 8, 2026');
  expect(text).toContain(
    '20.0B tokens: 20.0B cached context, 50M output, 0 new input. About $4,000 at API list prices.',
  );
  expect(text).toContain('Workstation, from October 5, 2026');
  expect(text).not.toContain('days old');
  await live.unmount();
});

test('stats older than three days are flagged', async () => {
  const live = await render(() => (
    <AgentStatsPanel stats={stats} now={Date.parse('2026-12-12T21:00:00.000Z')} />
  ));
  expect(live.container.querySelector('[role="alert"]')?.textContent).toContain(
    'These stats are 4 days old.',
  );
  await live.unmount();
});

/** A fact of the stats project. */
const fact = (id: string, text: string, source: Fact['source']): Fact => ({
  id,
  projectId: 'agent-stats',
  text,
  source,
  private: false,
  createdAt: asOf,
  updatedAt: asOf,
});

test('a stats fact shows as text with its Private toggle and delete, and an owner fact stays a field', async () => {
  const live = await render(() => (
    <FactList
      projectId="agent-stats"
      facts={[
        fact(
          'agent-stats-github-since-claude-code',
          'Using Claude Code since August 2025',
          'agent-stats',
        ),
        fact('f-own', 'Used Claude Code daily since August 2025', 'owner'),
      ]}
      suggestions={new Map()}
      track={() => {}}
    />
  ));
  const fields = [...live.container.querySelectorAll('textarea')].map((field) => field.value);
  expect(fields).toEqual(['Used Claude Code daily since August 2025']);
  expect(live.container.textContent).toContain('Using Claude Code since August 2025');
  expect(live.container.textContent).toContain('Kept up to date from your agent use');
  expect(live.container.querySelectorAll('[role="switch"], [aria-pressed]').length).toBeGreaterThan(
    0,
  );
  await live.unmount();
});

/** The stats facts of a document, as the bank holds them. */
const statsFacts = (document = statsDocument(asOf)) =>
  statsFactsOf(document).map(({ key, text }) => fact(`agent-stats-${key}`, text, 'agent-stats'));

test('a reworded line about a stats fact that a refresh changed is counted as hidden, and a quoted one is not', () => {
  const project = {
    id: 'agent-stats',
    roleId: '',
    name: 'Agent-driven development',
    context: '',
    action: '',
    result: '',
    learning: '',
    private: false,
    createdAt: asOf,
    updatedAt: asOf,
  };
  const sourcesOf = (facts: ReadonlyArray<Fact>) => ({
    tree: bankTree([], [project], facts),
    technologies: [],
    profile: undefined,
    credentials: { education: [], certifications: [] },
  });
  const runs = 'agent-stats-t3-runs-claude-code';
  const lines = [
    {
      part: 'Result' as const,
      text: 'Ran 2,000 Claude Code agent runs across 200 threads in T3 Code since October 2026',
      factIds: [runs],
    },
    {
      part: 'Action' as const,
      text: 'Directed 2,000 Claude Code agent runs',
      factIds: [runs],
      basis: 'x',
    },
  ];
  const refreshed = sourcesOf(statsFacts(statsDocument('2026-12-09T20:00:00.000Z', 1.1)));
  expect(hiddenLinesOf(lines, refreshed)).toBe(1);
  expect(hiddenLinesLabel(1)).toBe('1 line is');
  expect(hiddenLinesLabel(3)).toBe('3 lines are');
});

test('the resume says how many lines it hides, and that the bank changed only when it hides none', async () => {
  const counted = await render(() => <HiddenLinesNotice hidden={2} bankChanged={false} />);
  expect(counted.container.textContent).toBe(
    '2 lines are hidden because their facts changed. Write the resume again to use the current bank.',
  );
  await counted.unmount();
  const changed = await render(() => <HiddenLinesNotice hidden={0} bankChanged />);
  expect(changed.container.textContent).toContain('Your bank changed since this resume.');
  await changed.unmount();
  const quiet = await render(() => <HiddenLinesNotice hidden={0} bankChanged={false} />);
  expect(quiet.container.textContent).toBe('');
  await quiet.unmount();
});
