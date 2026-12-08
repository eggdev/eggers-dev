import { agentKeys, agentStatsLimits } from '@repo/bank/contract/agent-stats';
import type {
  AgentStatsDocument,
  GithubAgent,
  GithubMonth,
  GithubStats,
  T3Agent,
  T3Span,
  T3Stats,
  Tokens,
  UsageAgent,
  UsageMachine,
  UsageMonth,
  UsageStats,
} from '@repo/bank/contract/agent-stats';
import {
  agent,
  agents,
  amount,
  atMost,
  count,
  day,
  list,
  month,
  months,
  object,
  refuse,
  RefusedError,
  sourceTime,
  sum,
  time,
} from '@repo/bank/contract/agent-stats-fields';
import type { Fields } from '@repo/bank/contract/agent-stats-fields';

/*
 * The check of an agent stats document, which the server runs on each
 * upload and the collector runs before it sends one. It reads the untrusted
 * JSON into a new typed document, field by field, and refuses anything that
 * is not exactly the document of `agent-stats.ts`: a missing or extra field,
 * a count that is not whole or is past `agentStatsLimits`, a day out of
 * order or after the document, or a total that is not the sum of its parts.
 */

function githubAgent(value: unknown, path: string, asOf: string): GithubAgent {
  const fields = object(value, path, [
    'agent',
    'commits',
    'pullRequests',
    'firstCommit',
    'firstPullRequest',
    'months',
  ]);
  const item: GithubAgent = {
    agent: agent(fields.agent, `${path}.agent`),
    commits: count(fields.commits, `${path}.commits`),
    pullRequests: count(fields.pullRequests, `${path}.pullRequests`),
    firstCommit: day(fields.firstCommit, `${path}.firstCommit`, asOf, true),
    firstPullRequest: day(fields.firstPullRequest, `${path}.firstPullRequest`, asOf, true),
    months: months(
      list(fields.months, `${path}.months`, agentStatsLimits.months, (raw, at): GithubMonth => {
        const entry = object(raw, at, ['month', 'commits', 'pullRequests']);
        return {
          month: month(entry.month, `${at}.month`, asOf),
          commits: count(entry.commits, `${at}.commits`),
          pullRequests: count(entry.pullRequests, `${at}.pullRequests`),
        };
      }),
      `${path}.months`,
    ),
  };
  if (item.commits > 0 !== (item.firstCommit !== '')) {
    refuse(`${path}.firstCommit`, 'must name a day exactly when there are commits.');
  }
  if (item.pullRequests > 0 !== (item.firstPullRequest !== '')) {
    refuse(`${path}.firstPullRequest`, 'must name a day exactly when there are pull requests.');
  }
  if (
    sum(item.months, (entry) => entry.commits) !== item.commits ||
    sum(item.months, (entry) => entry.pullRequests) !== item.pullRequests
  ) {
    refuse(`${path}.months`, 'do not add up to the commits and pull requests.');
  }
  return item;
}

function githubOf(value: unknown, asOf: string): GithubStats {
  const fields = object(value, 'github', ['asOf', 'agents']);
  const at = sourceTime(fields.asOf, 'github.asOf', asOf);
  return {
    asOf: at,
    agents: agents(
      list(fields.agents, 'github.agents', agentKeys.length, (raw, path) =>
        githubAgent(raw, path, at),
      ),
      'github.agents',
    ),
  };
}

function span(fields: Fields, path: string): T3Span {
  const runs = count(fields.runs, `${path}.runs`);
  const threads = count(fields.threads, `${path}.threads`);
  atMost(threads, runs, `${path}.threads`, 'the runs');
  return {
    runs,
    threads,
    agentHours: amount(fields.agentHours, `${path}.agentHours`, agentStatsLimits.hours),
  };
}

const modelPattern = /^[\w.:/@-]{1,80}$/u;

function model(value: unknown, path: string): string {
  return typeof value === 'string' && modelPattern.test(value)
    ? value
    : refuse(path, 'is not the name of a model.');
}

function t3Agent(value: unknown, path: string, asOf: string): T3Agent {
  const fields = object(value, path, [
    'agent',
    'runs',
    'threads',
    'agentHours',
    'pullRequests',
    'merged',
    'projects',
    'firstUse',
    'lastUse',
    'models',
  ]);
  const item: T3Agent = {
    agent: agent(fields.agent, `${path}.agent`),
    ...span(fields, path),
    pullRequests: count(fields.pullRequests, `${path}.pullRequests`),
    merged: count(fields.merged, `${path}.merged`),
    projects: count(fields.projects, `${path}.projects`),
    firstUse: day(fields.firstUse, `${path}.firstUse`, asOf),
    lastUse: day(fields.lastUse, `${path}.lastUse`, asOf),
    models: list(fields.models, `${path}.models`, agentStatsLimits.models, model),
  };
  atMost(item.merged, item.pullRequests, `${path}.merged`, 'the pull requests');
  if (item.lastUse < item.firstUse) {
    refuse(`${path}.lastUse`, 'is before the first use.');
  }
  return item;
}

function t3Of(value: unknown, asOf: string): T3Stats {
  const fields = object(value, 't3', ['asOf', 'agents', 'total', 'last30Days']);
  const at = sourceTime(fields.asOf, 't3.asOf', asOf);
  const items = agents(
    list(fields.agents, 't3.agents', agentKeys.length, (raw, path) => t3Agent(raw, path, at)),
    't3.agents',
  );
  const totals = object(fields.total, 't3.total', [
    'runs',
    'threads',
    'agentHours',
    'pullRequests',
    'merged',
    'projects',
    'peakParallel',
    'firstUse',
  ]);
  const total = {
    ...span(totals, 't3.total'),
    pullRequests: count(totals.pullRequests, 't3.total.pullRequests'),
    merged: count(totals.merged, 't3.total.merged'),
    projects: count(totals.projects, 't3.total.projects'),
    peakParallel: count(totals.peakParallel, 't3.total.peakParallel', 1000),
    firstUse: day(totals.firstUse, 't3.total.firstUse', at, items.length === 0),
  };
  atMost(total.merged, total.pullRequests, 't3.total.merged', 'the pull requests');
  if (sum(items, (item) => item.runs) !== total.runs) {
    refuse('t3.total.runs', 'is not the sum of the runs of the agents.');
  }
  const last30Days = span(
    object(fields.last30Days, 't3.last30Days', ['runs', 'threads', 'agentHours']),
    't3.last30Days',
  );
  atMost(last30Days.runs, total.runs, 't3.last30Days.runs', 'the runs in all');
  return { asOf: at, agents: items, total, last30Days };
}

function tokens(value: unknown, path: string): Tokens {
  const fields = object(value, path, [
    'total',
    'uncachedInput',
    'cachedInput',
    'cacheCreation',
    'output',
    'reasoning',
    'costUsd',
  ]);
  const most = agentStatsLimits.tokens;
  const read: Tokens = {
    total: count(fields.total, `${path}.total`, most),
    uncachedInput: count(fields.uncachedInput, `${path}.uncachedInput`, most),
    cachedInput: count(fields.cachedInput, `${path}.cachedInput`, most),
    cacheCreation: count(fields.cacheCreation, `${path}.cacheCreation`, most),
    output: count(fields.output, `${path}.output`, most),
    reasoning: count(fields.reasoning, `${path}.reasoning`, most),
    costUsd: amount(fields.costUsd, `${path}.costUsd`, agentStatsLimits.costUsd),
  };
  if (read.uncachedInput + read.cachedInput + read.cacheCreation + read.output !== read.total) {
    refuse(`${path}.total`, 'is not uncached input, cached input, cache creation and output.');
  }
  return read;
}

const hostPattern = /^[0-9a-f]{12}$/u;

function machine(value: unknown, path: string, asOf: string): UsageMachine {
  const fields = object(value, path, ['host', 'label', 'source', 'since', 'until', 'agents']);
  const { host, label, source } = fields;
  if (typeof host !== 'string' || !hostPattern.test(host)) {
    refuse(`${path}.host`, 'is not a hash of 12 hex digits.');
  }
  if (typeof label !== 'string' || label.trim() === '' || label.length > agentStatsLimits.label) {
    refuse(`${path}.label`, `is not a name of 1 to ${String(agentStatsLimits.label)} characters.`);
  }
  if (source !== 't3-summary' && source !== 'raw-logs') {
    refuse(`${path}.source`, 'is not t3-summary or raw-logs.');
  }
  const item: UsageMachine = {
    host,
    label,
    source,
    since: day(fields.since, `${path}.since`, asOf),
    until: day(fields.until, `${path}.until`, asOf),
    agents: agents(
      list(fields.agents, `${path}.agents`, agentKeys.length, (raw, at) => {
        const entry = object(raw, at, ['agent', 'tokens', 'sessions']);
        return {
          agent: agent(entry.agent, `${at}.agent`),
          tokens: tokens(entry.tokens, `${at}.tokens`),
          sessions: count(entry.sessions, `${at}.sessions`),
        };
      }),
      `${path}.agents`,
    ),
  };
  if (item.since > item.until) {
    refuse(`${path}.since`, 'is after `until`.');
  }
  return item;
}

function usageAgent(value: unknown, path: string, asOf: string): UsageAgent {
  const fields = object(value, path, [
    'agent',
    'last90Days',
    'allTime',
    'since',
    'activeDays',
    'months',
  ]);
  const item: UsageAgent = {
    agent: agent(fields.agent, `${path}.agent`),
    last90Days: tokens(fields.last90Days, `${path}.last90Days`),
    allTime: tokens(fields.allTime, `${path}.allTime`),
    since: day(fields.since, `${path}.since`, asOf),
    activeDays: count(fields.activeDays, `${path}.activeDays`, 100_000),
    months: months(
      list(fields.months, `${path}.months`, agentStatsLimits.months, (raw, at): UsageMonth => {
        const entry = object(raw, at, ['month', 'tokens', 'activeDays']);
        return {
          month: month(entry.month, `${at}.month`, asOf),
          tokens: count(entry.tokens, `${at}.tokens`, agentStatsLimits.tokens),
          activeDays: count(entry.activeDays, `${at}.activeDays`, 31),
        };
      }),
      `${path}.months`,
    ),
  };
  atMost(
    item.last90Days.total,
    item.allTime.total,
    `${path}.last90Days.total`,
    'the tokens of all time',
  );
  return item;
}

function usageOf(value: unknown, asOf: string): UsageStats {
  const fields = object(value, 'usage', ['asOf', 'since', 'until', 'machines', 'agents']);
  const at = sourceTime(fields.asOf, 'usage.asOf', asOf);
  const since = day(fields.since, 'usage.since', at);
  const until = day(fields.until, 'usage.until', at);
  if (since > until) {
    refuse('usage.since', 'is after `until`.');
  }
  const machines = list(fields.machines, 'usage.machines', agentStatsLimits.machines, (raw, path) =>
    machine(raw, path, at),
  );
  const hosts = new Set<string>();
  for (const [index, item] of machines.entries()) {
    const path = `usage.machines[${String(index)}]`;
    if (hosts.has(item.host)) {
      refuse(`${path}.host`, 'counts a host that another machine counts already.');
    }
    hosts.add(item.host);
    if (item.since < since || item.until > until) {
      refuse(`${path}.since`, 'is not a span inside the window of the usage.');
    }
  }
  return {
    asOf: at,
    since,
    until,
    machines,
    agents: agents(
      list(fields.agents, 'usage.agents', agentKeys.length, (raw, path) =>
        usageAgent(raw, path, at),
      ),
      'usage.agents',
    ),
  };
}

/**
 * The document, when `value` is one, or the problem of its first field that
 * fails. `now` is the server's clock: a document from more than 30 days ago,
 * or from the future, is refused.
 */
export function readAgentStats(
  value: unknown,
  now: number,
): { readonly document: AgentStatsDocument } | { readonly problem: string } {
  try {
    const fields = object(value, 'document', ['version', 'asOf', 'github', 't3', 'usage']);
    if (fields.version !== 1) {
      refuse('document.version', 'is not 1.');
    }
    const asOf = time(fields.asOf, 'document.asOf');
    const at = Date.parse(asOf);
    if (at > now + agentStatsLimits.aheadMs || at < now - agentStatsLimits.oldestMs) {
      refuse('document.asOf', 'is in the future, or more than 30 days ago.');
    }
    return {
      document: {
        version: 1,
        asOf,
        github: fields.github === null ? null : githubOf(fields.github, asOf),
        t3: fields.t3 === null ? null : t3Of(fields.t3, asOf),
        usage: fields.usage === null ? null : usageOf(fields.usage, asOf),
      },
    };
  } catch (error) {
    if (error instanceof RefusedError) {
      return { problem: error.message };
    }
    throw error;
  }
}
