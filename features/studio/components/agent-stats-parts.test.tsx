import { expect, test } from 'bun:test';

import { AgentStatsPanel } from '@features/studio/components/agent-stats-parts';
import { FactList } from '@features/studio/components/fact-list';
import type { AgentStats } from '@repo/bank/contract/agent-stats';
import type { Fact } from '@repo/bank/contract/bank';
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
