import { Database } from 'bun:sqlite';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as Github from '@tools/agent-stats/github';
import type { Search } from '@tools/agent-stats/github';

/*
 * Fixtures of the collector's tests: a T3 Code database with the tables and
 * columns the reader needs, a usage summary, and session logs. Every
 * project, thread and pull request is invented.
 */

/** A folder that removes itself when the test's `using` ends. */
export function tempDir(prefix: string) {
  const root = mkdtempSync(path.join(tmpdir(), prefix));
  return { root, [Symbol.dispose]: () => rmSync(root, { recursive: true, force: true }) };
}

export type FixtureRun = {
  readonly thread: string;
  readonly provider: string;
  readonly start: string;
  readonly end: string;
  readonly status?: string;
  readonly model?: string;
};

export type FixtureThread = {
  readonly id: string;
  readonly project: string;
  readonly pulls?: ReadonlyArray<{ readonly url: string; readonly state: string }>;
};

/** A T3 Code database at `file`, with its runs and threads. `drop` leaves a column out of the runs. */
export function t3Database(
  file: string,
  runs: ReadonlyArray<FixtureRun>,
  threads: ReadonlyArray<FixtureThread>,
  drop = '',
) {
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file, { create: true });
  const columns = [
    'run_id TEXT PRIMARY KEY',
    'thread_id TEXT NOT NULL',
    'ordinal INTEGER NOT NULL',
    'provider TEXT NOT NULL',
    'status TEXT NOT NULL',
    'requested_at TEXT NOT NULL',
    'completed_at TEXT',
    'payload_json TEXT NOT NULL',
    'provider_instance_id TEXT',
  ].filter((column) => !column.startsWith(`${drop} `));
  db.run(`CREATE TABLE orchestration_v2_projection_runs (${columns.join(', ')})`);
  db.run(
    'CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, payload_json TEXT NOT NULL)',
  );
  if (drop === '') {
    for (const [index, run] of runs.entries()) {
      db.run('INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
        `run-${String(index)}`,
        run.thread,
        index,
        run.provider,
        run.status ?? 'completed',
        run.start,
        run.end,
        JSON.stringify({ startedAt: run.start, modelSelection: { model: run.model ?? 'model-a' } }),
        run.provider,
      ]);
    }
  }
  for (const thread of threads) {
    db.run('INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, ?, ?)', [
      thread.id,
      thread.project,
      'A secret title',
      JSON.stringify({
        title: 'A secret title',
        pullRequests: (thread.pulls ?? []).map((pull) => ({
          url: pull.url,
          snapshot: { state: pull.state, title: 'A secret PR title' },
        })),
      }),
    ]);
  }
  db.close();
}

export type FixtureBucket = {
  readonly day: string;
  readonly provider: string;
  readonly cached: number;
  readonly output: number;
  readonly reasoning?: number;
  readonly cost?: number;
};

/** A usage summary of T3 Code: one window per entry, with its sources and buckets. */
export function usageSummary(
  host: string,
  windows: ReadonlyArray<{
    readonly since: string;
    readonly until: string;
    readonly buckets: ReadonlyArray<FixtureBucket>;
  }>,
) {
  return JSON.stringify({
    version: 1,
    contractVersion: 6,
    entries: windows.map((window) => ({
      key: 'k',
      summary: {
        contractVersion: 6,
        sinceDay: window.since,
        untilDay: window.until,
        sources: ['claude', 'codex', 'antigravity', 'pi'].map((provider) => ({
          fingerprint: {
            hostId: host,
            provider,
            resolvedHomePath: `/home/someone/.${provider}`,
            volumeId: '1',
          },
          status: 'ok',
          distinctSessions: 10,
        })),
        buckets: window.buckets.map((bucket) => ({
          day: bucket.day,
          provider: bucket.provider,
          model: 'model-a',
          sourcePath: '/home/someone/.claude/projects',
          totals: {
            uncachedInputTokens: 0,
            cachedInputTokens: bucket.cached,
            cacheCreationTokens: 0,
            outputTokens: bucket.output,
            reasoningTokens: bucket.reasoning ?? 0,
          },
          costUsd: bucket.cost ?? 0,
          sessions: 3,
        })),
      },
    })),
  });
}

/** Writes a file and its folders. */
export function write(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

export const asOf = '2026-12-08T20:00:00.000Z';

export const runs = [
  // Two Claude Code runs that overlap, in two threads of one project.
  {
    thread: 't1',
    provider: 'claudeAgent',
    start: '2026-10-28T10:00:00.000Z',
    end: '2026-10-28T12:00:00.000Z',
    model: 'claude-opus-5-5',
  },
  {
    thread: 't2',
    provider: 'claudeAgent',
    start: '2026-10-28T11:00:00.000Z',
    end: '2026-10-28T11:30:00.000Z',
    model: 'claude-opus-5-5',
  },
  {
    thread: 't2',
    provider: 'claudeAgent',
    start: '2026-12-01T09:00:00.000Z',
    end: '2026-12-01T10:00:00.000Z',
    model: 'claude-fable-5-2',
  },
  // A Codex run in a thread that Claude Code also ran in.
  {
    thread: 't2',
    provider: 'codex',
    start: '2026-11-06T09:00:00.000Z',
    end: '2026-11-06T09:30:00.000Z',
    model: 'gpt-6.2-sol',
  },
  // Neither a failed run nor a local experiment counts.
  {
    thread: 't3',
    provider: 'claudeAgent',
    start: '2026-12-02T09:00:00.000Z',
    end: '2026-12-02T10:00:00.000Z',
    status: 'failed',
  },
  {
    thread: 't4',
    provider: 'qwen',
    start: '2026-12-02T09:00:00.000Z',
    end: '2026-12-02T10:00:00.000Z',
  },
];

export const threads = [
  { id: 't1', project: 'proj-a', pulls: [{ url: 'https://example.test/pr/1', state: 'merged' }] },
  {
    id: 't2',
    project: 'proj-b',
    pulls: [
      { url: 'https://example.test/pr/1', state: 'merged' },
      { url: 'https://example.test/pr/2', state: 'open' },
    ],
  },
  { id: 't3', project: 'proj-c' },
  { id: 't4', project: 'proj-d' },
];

/** A fake search: commit counts by query, recording each query. */
export function fakeSearch(
  answers: (query: string, oldest: boolean) => { total: number; first: string },
) {
  const queries: string[] = [];
  const search: Search = (_kind, query, oldest) => {
    queries.push(`${oldest ? 'oldest ' : ''}${query}`);
    return Promise.resolve(answers(query, oldest));
  };
  return { search, queries };
}

export const claudeCommits = Github.queryOf('octo', 'commits', ['"co-authored-by: claude"']);

/** Invented attribution: Claude commits in two months, PRs in one, and nothing for the others. */
export const github = (query: string, oldest: boolean) => {
  if (query.startsWith(claudeCommits)) {
    if (oldest) {
      return { total: 30, first: '2026-10-05' };
    }
    const byMonth: Record<string, number> = { '2026-10-01': 10, '2026-11-01': 15 };
    const month = Object.keys(byMonth).find((day) => query.includes(day)) ?? '';
    return { total: byMonth[month] ?? 5, first: '' };
  }
  if (query.includes('generated with claude code')) {
    return oldest
      ? { total: 4, first: '2026-11-20' }
      : { total: query.includes('2026-11-01') ? 3 : 1, first: '' };
  }
  return { total: 0, first: '' };
};

export const spark = usageSummary('host-spark', [
  {
    since: '2026-09-10',
    until: '2026-12-08',
    buckets: [
      { day: '2026-12-07', provider: 'claude', cached: 1000, output: 10, reasoning: 99, cost: 1.5 },
      { day: '2026-12-08', provider: 'claude', cached: 2000, output: 20, cost: 2.25 },
      { day: '2026-12-08', provider: 'codex', cached: 500, output: 5 },
      { day: '2026-12-08', provider: 'pi', cached: 9999, output: 9 },
    ],
  },
  // A shorter window the tab showed once: the reader takes the longest.
  { since: '2026-11-09', until: '2026-12-08', buckets: [] },
]);
export const mini = usageSummary('host-mini', [
  {
    since: '2026-09-10',
    until: '2026-12-08',
    buckets: [{ day: '2026-12-08', provider: 'claude', cached: 300, output: 3 }],
  },
]);

/** A Codex token_count event with its running total. */
export const codexEvent = (total: number) =>
  JSON.stringify({
    timestamp: '2026-12-08T10:00:00Z',
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {
        total_token_usage: { total_tokens: total },
        last_token_usage: {
          input_tokens: 50,
          cached_input_tokens: 40,
          output_tokens: 3,
          reasoning_output_tokens: 1,
        },
      },
    },
  });
