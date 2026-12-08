import { expect, test } from 'bun:test';
import path from 'node:path';

import { asOf, runs, t3Database, tempDir, threads } from '@tools/agent-stats/fixtures';
import { checkT3Schema, openT3, peakParallel, readT3Runs } from '@tools/agent-stats/t3-runs';

test('the T3 Code reader counts completed runs, threads, agent hours, linked pull requests and projects, per agent', () => {
  using dir = tempDir('agent-stats-t3-');
  const file = path.join(dir.root, 'statev2.sqlite');
  t3Database(file, runs, threads);
  const db = openT3(file);
  const stats = readT3Runs(db, asOf, 'UTC');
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
  using dir = tempDir('agent-stats-t3-');
  const file = path.join(dir.root, 'statev2.sqlite');
  t3Database(file, runs, threads);
  const db = openT3(file);
  expect(() => db.run('CREATE TABLE x (a)')).toThrow(/readonly/u);
  db.close();
  const broken = path.join(dir.root, 'broken.sqlite');
  t3Database(broken, [], [], 'completed_at');
  const old = openT3(broken);
  expect(() => checkT3Schema(old)).toThrow(
    "T3 Code's table orchestration_v2_projection_runs has no column completed_at. Its schema changed: update tools/agent-stats/t3-runs.ts.",
  );
  old.close();
});

test('the peak counts runs that run at one moment, and one that ends as another starts is not parallel', () => {
  expect(
    peakParallel([
      { start: 0, end: 10 },
      { start: 5, end: 15 },
      { start: 6, end: 7 },
    ]),
  ).toBe(3);
  expect(
    peakParallel([
      { start: 0, end: 10 },
      { start: 10, end: 20 },
    ]),
  ).toBe(1);
});
