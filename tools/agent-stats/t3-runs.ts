import { Database, constants } from 'bun:sqlite';

import * as AgentStats from '@repo/bank/contract/agent-stats';
import type { AgentKey, T3Agent, T3Stats } from '@repo/bank/contract/agent-stats';

/*
 * The runs of T3 Code, from its own SQLite database. T3 Code's schema is
 * internal to it and can change, so the reader checks each table and column
 * it needs first, and stops with a plain message when one is missing. It
 * opens the database read-only, with its WAL, and reads no message text, no
 * title and no path: only times, IDs to count, the selected model, and the
 * state of each linked pull request.
 */

/** The provider instances of T3 Code that are agents of the stats. pi and qwen are local experiments. */
const t3Agents: Readonly<Record<string, AgentKey>> = {
  claudeAgent: 'claude-code',
  codex: 'codex',
  antigravity: 'antigravity',
};

/** The tables and columns the reader needs. */
const t3Schema = {
  orchestration_v2_projection_runs: [
    'run_id',
    'thread_id',
    'provider_instance_id',
    'status',
    'requested_at',
    'completed_at',
    'payload_json',
  ],
  orchestration_v2_projection_threads: ['thread_id', 'project_id', 'payload_json'],
} as const;

/** One completed run, as the reader takes it. */
type Run = {
  readonly threadId: string;
  readonly agent: AgentKey;
  readonly start: number;
  readonly end: number;
  readonly model: string;
};

/** Opens T3 Code's database read-only, by its URI with `mode=ro`, so nothing can write to it. */
export function openT3(path: string): Database {
  return new Database(
    `file:${encodeURI(path)}?mode=ro`,
    constants.SQLITE_OPEN_READONLY | constants.SQLITE_OPEN_URI,
  );
}

/** Stops with a plain message when T3 Code's schema lacks a table or a column the reader needs. */
export function checkT3Schema(db: Database) {
  for (const [table, columns] of Object.entries(t3Schema)) {
    const present = new Set(
      db
        .query<{ name: string }, []>(`SELECT name FROM pragma_table_info('${table}')`)
        .all()
        .map((row) => row.name),
    );
    if (present.size === 0) {
      throw new Error(
        `T3 Code's database has no table ${table}. Its schema changed: update tools/agent-stats/t3-runs.ts.`,
      );
    }
    const missing = columns.filter((column) => !present.has(column));
    if (missing.length > 0) {
      throw new Error(
        `T3 Code's table ${table} has no column ${missing.join(', ')}. Its schema changed: update tools/agent-stats/t3-runs.ts.`,
      );
    }
  }
}

/** The day of a time in a time zone, as `YYYY-MM-DD`. */
export const dayIn = (time: number, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(time);

/**
 * The day of a run: its day in the time zone, but never a day after its UTC
 * day, so a run late in the evening east of UTC never lands after the
 * document's own day, which the server reads in UTC.
 */
export function runDay(time: number, timeZone: string): string {
  const local = dayIn(time, timeZone);
  const utc = new Date(time).toISOString().slice(0, 10);
  return local < utc ? local : utc;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The pull requests that a thread links, by URL, with whether each merged. */
function pullRequestsOf(payload: string): ReadonlyMap<string, boolean> {
  const parsed: unknown = JSON.parse(payload);
  const links = isRecord(parsed) ? parsed['pullRequests'] : undefined;
  const found = new Map<string, boolean>();
  for (const link of Array.isArray(links) ? links : []) {
    if (isRecord(link) && typeof link['url'] === 'string') {
      const snapshot = isRecord(link['snapshot']) ? link['snapshot'] : {};
      found.set(
        link['url'],
        snapshot['state'] === 'merged' ||
          (typeof snapshot['mergedAt'] === 'string' && snapshot['mergedAt'] !== ''),
      );
    }
  }
  return found;
}

/** The completed runs of the agents, each with the time it ran. */
/** The provider instances of local experiments, which the stats leave out on purpose. */
const experiments = new Set(['qwen', 'pi']);

/**
 * The completed runs of the agents, each with the time it ran. A completed
 * run of a provider instance the reader does not know, or a database with
 * runs and none completed, is warned about: T3 Code may have renamed one.
 */
function runsOf(db: Database, warn: (line: string) => void): ReadonlyArray<Run> {
  const statuses = db
    .query<{ status: string; n: number }, []>(
      'SELECT status, COUNT(*) AS n FROM orchestration_v2_projection_runs GROUP BY status',
    )
    .all();
  if (statuses.length > 0 && !statuses.some((row) => row.status === 'completed')) {
    warn(
      `T3 Code's runs have no status "completed", only ${statuses.map((row) => row.status).join(', ')}. Its statuses changed: update tools/agent-stats/t3-runs.ts.`,
    );
  }
  const rows = db
    .query<
      {
        thread_id: string;
        provider_instance_id: string | null;
        requested_at: string;
        completed_at: string | null;
        started: string | null;
        model: string | null;
      },
      []
    >(
      `SELECT thread_id, provider_instance_id, requested_at, completed_at,
              json_extract(payload_json, '$.startedAt') AS started,
              json_extract(payload_json, '$.modelSelection.model') AS model
         FROM orchestration_v2_projection_runs
        WHERE status = 'completed' AND completed_at IS NOT NULL`,
    )
    .all();
  const unknown = new Map<string, number>();
  const runs = rows.flatMap((row): Run[] => {
    const instance = row.provider_instance_id ?? '';
    const agent = t3Agents[instance];
    if (!agent && !experiments.has(instance)) {
      unknown.set(instance, (unknown.get(instance) ?? 0) + 1);
    }
    const end = Date.parse(row.completed_at ?? '');
    const start = Date.parse(row.started ?? row.requested_at);
    if (!agent || Number.isNaN(end) || Number.isNaN(start)) {
      return [];
    }
    return [
      { threadId: row.thread_id, agent, start: Math.min(start, end), end, model: row.model ?? '' },
    ];
  });
  for (const [instance, count] of unknown) {
    warn(
      `${String(count)} completed T3 Code runs have the provider instance "${instance || '(none)'}", which the stats do not know. They are left out: add it to t3Agents in tools/agent-stats/t3-runs.ts if it is an agent.`,
    );
  }
  return runs;
}

const hoursOf = (runs: ReadonlyArray<Run>) =>
  Math.round(runs.reduce((sum, run) => sum + (run.end - run.start), 0) / 360_000) / 10;

/** The most runs that ran at one moment. */
export function peakParallel(
  runs: ReadonlyArray<{ readonly start: number; readonly end: number }>,
) {
  const edges = runs
    .flatMap((run) => [
      [run.start, 1],
      [run.end, -1],
    ])
    .toSorted((a, b) => (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0));
  let running = 0;
  let peak = 0;
  for (const [, step] of edges) {
    running += step ?? 0;
    peak = Math.max(peak, running);
  }
  return peak;
}

/** The models the runs selected, the most used first. */
function modelsOf(runs: ReadonlyArray<Run>) {
  const counts = new Map<string, number>();
  for (const run of runs.filter((each) => /^[\w.:/@-]{1,80}$/u.test(each.model))) {
    counts.set(run.model, (counts.get(run.model) ?? 0) + 1);
  }
  return [...counts]
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([model]) => model)
    .slice(0, 50);
}

/**
 * The runs of T3 Code as of `asOf`. Agent hours sum each run's time from its
 * start to its completion, so parallel runs overlap. A pull request counts
 * for an agent when a thread that the agent ran in links it, and once in the
 * total. Days are in `timeZone`.
 */
export function readT3Runs(
  db: Database,
  asOf: string,
  timeZone: string,
  warn: (line: string) => void = (line) => process.stderr.write(`${line}\n`),
): T3Stats {
  checkT3Schema(db);
  const runs = runsOf(db, warn);
  const threads = new Map(
    db
      .query<{ thread_id: string; project_id: string; payload_json: string }, []>(
        'SELECT thread_id, project_id, payload_json FROM orchestration_v2_projection_threads',
      )
      .all()
      .map((row) => [row.thread_id, row]),
  );
  const linksOf = (threadIds: ReadonlySet<string>) => {
    const links = new Map<string, boolean>();
    const projects = new Set<string>();
    for (const id of threadIds) {
      const thread = threads.get(id);
      if (thread) {
        projects.add(thread.project_id);
        for (const [url, merged] of pullRequestsOf(thread.payload_json)) {
          links.set(url, merged || (links.get(url) ?? false));
        }
      }
    }
    const merged = [...links.values()].filter(Boolean).length;
    return { pullRequests: links.size, merged, projects: projects.size };
  };
  const agents = AgentStats.agentKeys.flatMap((agent): T3Agent[] => {
    const own = runs.filter((run) => run.agent === agent);
    if (own.length === 0) {
      return [];
    }
    const threadIds = new Set(own.map((run) => run.threadId));
    const days = own.map((run) => runDay(run.start, timeZone)).toSorted();
    return [
      {
        agent,
        runs: own.length,
        threads: threadIds.size,
        agentHours: hoursOf(own),
        ...linksOf(threadIds),
        firstUse: days[0] ?? '',
        lastUse: days.at(-1) ?? '',
        models: modelsOf(own),
      },
    ];
  });
  const allThreads = new Set(runs.map((run) => run.threadId));
  const since = Date.parse(asOf) - AgentStats.t3RecentDays * 86_400_000;
  const recent = runs.filter((run) => run.end >= since);
  return {
    asOf,
    agents,
    total: {
      runs: runs.length,
      threads: allThreads.size,
      agentHours: hoursOf(runs),
      ...linksOf(allThreads),
      peakParallel: peakParallel(runs),
      firstUse: agents.map((item) => item.firstUse).toSorted()[0] ?? '',
    },
    last30Days: {
      runs: recent.length,
      threads: new Set(recent.map((run) => run.threadId)).size,
      agentHours: hoursOf(recent),
    },
  };
}
