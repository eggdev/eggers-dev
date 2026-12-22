import { expect, test } from 'bun:test';
import path from 'node:path';

import * as Fixtures from '@tools/agent-stats/fixtures';
import * as T3Runs from '@tools/agent-stats/t3-runs';

test('the T3 Code reader counts completed runs, threads, agent hours, linked pull requests and projects, per agent', () => {
  using dir = Fixtures.tempDir('agent-stats-t3-');
  const file = path.join(dir.root, 'statev2.sqlite');
  Fixtures.t3Database(file, Fixtures.runs, Fixtures.threads);
  const db = T3Runs.openT3(file);
  const stats = T3Runs.readT3Runs(db, Fixtures.asOf, 'UTC');
  db.close();
  expect(stats.agents).toEqual([
    {
      agent: 'claude-code',
      runs: 3,
      threads: 2,
      agentHours: 3.5,
      pullRequests: 2,
      merged: 1,
      projects: 2,
      firstUse: '2026-10-28',
      lastUse: '2026-12-01',
      models: ['claude-opus-5-5', 'claude-fable-5-2'],
    },
    {
      agent: 'codex',
      runs: 1,
      threads: 1,
      agentHours: 0.5,
      pullRequests: 2,
      merged: 1,
      projects: 1,
      firstUse: '2026-11-06',
      lastUse: '2026-11-06',
      models: ['gpt-6.2-sol'],
    },
  ]);
  // Each thread, pull request and project counts once in the total.
  expect(stats.total).toEqual({
    runs: 4,
    threads: 2,
    agentHours: 4,
    pullRequests: 2,
    merged: 1,
    projects: 2,
    peakParallel: 2,
    firstUse: '2026-10-28',
  });
  // The 30 days to December 8 start on November 8, after the Codex run.
  expect(stats.last30Days).toEqual({ runs: 1, threads: 1, agentHours: 1 });
  // Nothing of a title or a link leaves the reader.
  expect(JSON.stringify(stats)).not.toMatch(/secret|example\.test|proj-/u);
});

test('the reader opens the database read-only, and stops plainly when the schema lacks a column', () => {
  using dir = Fixtures.tempDir('agent-stats-t3-');
  const file = path.join(dir.root, 'statev2.sqlite');
  Fixtures.t3Database(file, Fixtures.runs, Fixtures.threads);
  const db = T3Runs.openT3(file);
  expect(() => db.run('CREATE TABLE x (a)')).toThrow(/readonly/u);
  db.close();
  const broken = path.join(dir.root, 'broken.sqlite');
  Fixtures.t3Database(broken, [], [], 'completed_at');
  const old = T3Runs.openT3(broken);
  expect(() => T3Runs.checkT3Schema(old)).toThrow(
    "T3 Code's table orchestration_v2_projection_runs has no column completed_at. Its schema changed: update tools/agent-stats/t3-runs.ts.",
  );
  old.close();
});

test('the peak counts runs that run at one moment, and one that ends as another starts is not parallel', () => {
  expect(
    T3Runs.peakParallel([
      { start: 0, end: 10 },
      { start: 5, end: 15 },
      { start: 6, end: 7 },
    ]),
  ).toBe(3);
  expect(
    T3Runs.peakParallel([
      { start: 0, end: 10 },
      { start: 10, end: 20 },
    ]),
  ).toBe(1);
});

test('a run late in the evening east of UTC never lands after its UTC day', () => {
  // 23:30 UTC is the next morning in Tokyo; the day stays the UTC day.
  expect(T3Runs.runDay(Date.parse('2026-12-08T23:30:00.000Z'), 'Asia/Tokyo')).toBe('2026-12-08');
  // West of UTC the local day is the earlier one, and it stands.
  expect(T3Runs.runDay(Date.parse('2026-12-09T02:00:00.000Z'), 'America/New_York')).toBe(
    '2026-12-08',
  );
});

test('the reader warns of completed runs of a provider it does not know, and of runs with no completed status', () => {
  using dir = Fixtures.tempDir('agent-stats-t3-');
  const file = path.join(dir.root, 'statev2.sqlite');
  Fixtures.t3Database(
    file,
    [
      ...Fixtures.runs,
      {
        thread: 't1',
        provider: 'grok',
        start: '2026-12-01T09:00:00.000Z',
        end: '2026-12-01T10:00:00.000Z',
      },
    ],
    Fixtures.threads,
  );
  const warnings: string[] = [];
  const db = T3Runs.openT3(file);
  const stats = T3Runs.readT3Runs(db, Fixtures.asOf, 'UTC', (line) => warnings.push(line));
  db.close();
  expect(stats.total.runs).toBe(4);
  expect(warnings).toEqual([
    '1 completed T3 Code runs have the provider instance "grok", which the stats do not know. They are left out: add it to t3Agents in tools/agent-stats/t3-runs.ts if it is an agent.',
  ]);
  const renamed = path.join(dir.root, 'renamed.sqlite');
  Fixtures.t3Database(
    renamed,
    Fixtures.runs.map((run) => ({ ...run, status: 'done' })),
    Fixtures.threads,
  );
  const quiet: string[] = [];
  const other = T3Runs.openT3(renamed);
  T3Runs.readT3Runs(other, Fixtures.asOf, 'UTC', (line) => quiet.push(line));
  other.close();
  expect(quiet[0]).toContain('T3 Code\'s runs have no status "completed", only done.');
});
