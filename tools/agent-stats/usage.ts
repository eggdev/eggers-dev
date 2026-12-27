import { createHash } from 'node:crypto';

import * as AgentStats from '@repo/bank/contract/agent-stats';
import type {
  AgentKey,
  Tokens,
  UsageAgent,
  UsageMachine,
  UsageStats,
} from '@repo/bank/contract/agent-stats';
import { Schema } from 'effect';

/*
 * The tokens of T3 Code's Usage tab, per machine. T3 Code keeps a summary
 * of each machine's session logs in `~/.t3/userdata/usage-summary-cache-v1.json`;
 * the tab adds the summaries of the linked machines. This reader does the
 * same, with the tab's formula: total = uncached input + cached input +
 * cache creation + output. Reasoning tokens are part of output, so the total
 * leaves them out. pi and other local experiments are left out.
 *
 * The summary's format is internal to T3 Code: the reader checks each field
 * it needs and stops with a plain message when one is missing. Where a
 * machine has no summary, `raw-logs.ts` counts its session logs instead.
 *
 * The summary keeps about 90 days, so the collector keeps each day it has
 * read in a cache: all time is every day kept, from the first.
 */

/** The providers of T3 Code's usage that are agents of the stats. */
const usageAgents: Readonly<Record<string, AgentKey>> = {
  claude: 'claude-code',
  codex: 'codex',
  antigravity: 'antigravity',
};

/** One machine's tokens by day and agent, with the days its read covers. */
export type MachineRead = {
  readonly hostIds: ReadonlyArray<string>;
  readonly label: string;
  readonly source: 't3-summary' | 'raw-logs';
  readonly since: string;
  readonly until: string;
  readonly sessions: Readonly<Partial<Record<AgentKey, number>>>;
  readonly days: Readonly<Record<string, Readonly<Partial<Record<AgentKey, Tokens>>>>>;
};

export const zeroTokens: Tokens = {
  total: 0,
  uncachedInput: 0,
  cachedInput: 0,
  cacheCreation: 0,
  output: 0,
  reasoning: 0,
  costUsd: 0,
};

const cents = (value: number) => Math.round(value * 100) / 100;

/** The sum of two counts of tokens. */
export function added(a: Tokens, b: Tokens): Tokens {
  return {
    total: a.total + b.total,
    uncachedInput: a.uncachedInput + b.uncachedInput,
    cachedInput: a.cachedInput + b.cachedInput,
    cacheCreation: a.cacheCreation + b.cacheCreation,
    output: a.output + b.output,
    reasoning: a.reasoning + b.reasoning,
    costUsd: cents(a.costUsd + b.costUsd),
  };
}

/** The sum of many counts of tokens. */
function summed(items: Iterable<Tokens>): Tokens {
  let total = zeroTokens;
  for (const item of items) {
    total = added(total, item);
  }
  return total;
}

/** Tokens with the tab's total. */
export function tokensFrom(parts: Omit<Tokens, 'total'>): Tokens {
  return {
    ...parts,
    total: parts.uncachedInput + parts.cachedInput + parts.cacheCreation + parts.output,
    costUsd: cents(parts.costUsd),
  };
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function field(value: unknown, key: string, where: string): unknown {
  if (!isRecord(value) || !(key in value)) {
    throw new Error(
      `T3 Code's usage summary has no ${where}.${key}. Its format changed: update tools/agent-stats/usage.ts.`,
    );
  }
  return value[key];
}

function wholeNumber(value: unknown, where: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`T3 Code's usage summary has no whole number at ${where}.`);
  }
  return value;
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`T3 Code's usage summary has no text at ${where}.`);
  }
  return value;
}

function list(value: unknown, where: string): ReadonlyArray<unknown> {
  if (!Array.isArray(value)) {
    throw new TypeError(`T3 Code's usage summary has no list at ${where}.`);
  }
  return value;
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * One machine's read of T3 Code's usage summary. The file may hold more
 * than one window, one for each range the tab showed; the reader takes the
 * one that reaches the latest day, and of those the longest. Each host ID
 * of its sources is the machine's.
 */
export function readUsageSummary(json: string, label: string): MachineRead {
  const entries = list(field(JSON.parse(json), 'entries', 'file'), 'entries');
  const summaries = entries.map((entry, index) => {
    const summary = field(entry, 'summary', `entries[${String(index)}]`);
    const since = text(field(summary, 'sinceDay', 'summary'), 'summary.sinceDay');
    const until = text(field(summary, 'untilDay', 'summary'), 'summary.untilDay');
    if (!dayPattern.test(since) || !dayPattern.test(until)) {
      throw new Error("T3 Code's usage summary has a window that is not two days.");
    }
    return { summary, since, until };
  });
  const [chosen] = summaries.toSorted(
    (a, b) => b.until.localeCompare(a.until) || a.since.localeCompare(b.since),
  );
  if (!chosen) {
    throw new Error(
      "T3 Code's usage summary holds no window. Open the Usage tab once on that machine.",
    );
  }
  const hostIds = new Set<string>();
  const sessions: Partial<Record<AgentKey, number>> = {};
  for (const [index, source] of list(
    field(chosen.summary, 'sources', 'summary'),
    'sources',
  ).entries()) {
    const where = `sources[${String(index)}]`;
    const fingerprint = field(source, 'fingerprint', where);
    hostIds.add(text(field(fingerprint, 'hostId', `${where}.fingerprint`), `${where}.hostId`));
    const agent = usageAgents[text(field(fingerprint, 'provider', `${where}.fingerprint`), where)];
    const status = text(field(source, 'status', where), `${where}.status`);
    const count = wholeNumber(
      field(source, 'distinctSessions', where),
      `${where}.distinctSessions`,
    );
    if (agent && status !== 'missing') {
      sessions[agent] = (sessions[agent] ?? 0) + count;
    }
  }
  const days: Record<string, Partial<Record<AgentKey, Tokens>>> = {};
  for (const [index, bucket] of list(
    field(chosen.summary, 'buckets', 'summary'),
    'buckets',
  ).entries()) {
    const where = `buckets[${String(index)}]`;
    const day = text(field(bucket, 'day', where), `${where}.day`);
    const agent = usageAgents[text(field(bucket, 'provider', where), `${where}.provider`)];
    const totals = field(bucket, 'totals', where);
    const number = (key: string) =>
      wholeNumber(field(totals, key, `${where}.totals`), `${where}.totals.${key}`);
    const cost = field(bucket, 'costUsd', where);
    const tokens = tokensFrom({
      uncachedInput: number('uncachedInputTokens'),
      cachedInput: number('cachedInputTokens'),
      cacheCreation: number('cacheCreationTokens'),
      output: number('outputTokens'),
      reasoning: number('reasoningTokens'),
      costUsd: typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : 0,
    });
    if (agent) {
      const ofDay = days[day] ?? {};
      ofDay[agent] = added(ofDay[agent] ?? zeroTokens, tokens);
      days[day] = ofDay;
    }
  }
  return {
    hostIds: [...hostIds].toSorted(),
    label,
    source: 't3-summary',
    since: chosen.since,
    until: chosen.until,
    sessions,
    days,
  };
}

/** A short hash of a text, so the document and the cache name no host. */
const hashOf = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 12);

/** Stops when two machines name one host, so no session counts twice. */
export function checkDistinctHosts(reads: ReadonlyArray<MachineRead>) {
  const owner = new Map<string, string>();
  for (const read of reads) {
    for (const host of read.hostIds) {
      const other = owner.get(host);
      if (other !== undefined) {
        throw new Error(
          `The machines "${other}" and "${read.label}" both report the host ${host}. Read each machine once.`,
        );
      }
      owner.set(host, read.label);
    }
  }
}

/** One machine as the cache keeps it: the hash of each of its host IDs, and its days. */
type CachedMachine = Omit<MachineRead, 'hostIds'> & { readonly hosts: ReadonlyArray<string> };

/** The days the collector keeps for each machine, by the hash of its hosts. */
export type UsageCache = {
  readonly version: 2;
  readonly machines: Readonly<Record<string, CachedMachine>>;
};

export const emptyUsageCache: UsageCache = { version: 2, machines: {} };

const tokenSchema = Schema.Struct({
  total: Schema.Number,
  uncachedInput: Schema.Number,
  cachedInput: Schema.Number,
  cacheCreation: Schema.Number,
  output: Schema.Number,
  reasoning: Schema.Number,
  costUsd: Schema.Number,
});
const isUsageCache = Schema.is(
  Schema.Struct({
    version: Schema.Literal(2),
    machines: Schema.Record(
      Schema.String,
      Schema.Struct({
        hosts: Schema.Array(Schema.String),
        label: Schema.String,
        source: Schema.Literals(['t3-summary', 'raw-logs']),
        since: Schema.String,
        until: Schema.String,
        sessions: Schema.Record(Schema.String, Schema.Number),
        days: Schema.Record(Schema.String, Schema.Record(Schema.String, tokenSchema)),
      }),
    ),
  }),
);

/** Rebuild old or malformed cache entries from the next machine reads. */
export const usageCacheOf = (value: unknown): UsageCache =>
  isUsageCache(value) ? value : emptyUsageCache;

/**
 * The cache with each read. A read takes over each kept machine that shares
 * a host ID or its label with it, so a machine whose hosts changed is still
 * one machine: the days its window covers come from the read, so a day that
 * had tokens and has none now is gone, and the days before it stay. A machine
 * that could not be read keeps its days as they were.
 */
export function mergedUsage(cache: UsageCache, reads: ReadonlyArray<MachineRead>): UsageCache {
  const machines: Record<string, CachedMachine> = { ...cache.machines };
  for (const read of reads) {
    const ids = read.hostIds.map(hashOf);
    const matching = Object.entries(machines)
      .filter(([, kept]) => kept.label === read.label || kept.hosts.some((id) => ids.includes(id)))
      .toSorted(([, a], [, b]) => a.until.localeCompare(b.until));
    const days: Record<string, Partial<Record<AgentKey, Tokens>>> = {};
    const hosts = new Set(ids);
    let { since } = read;
    for (const [key, kept] of matching) {
      for (const [day, tokens] of Object.entries(kept.days)) {
        if (day < read.since || day > read.until) {
          days[day] = tokens;
        }
      }
      for (const id of kept.hosts) {
        hosts.add(id);
      }
      since = kept.since < since ? kept.since : since;
      Reflect.deleteProperty(machines, key);
    }
    Object.assign(days, read.days);
    const sorted = [...hosts].toSorted();
    machines[hashOf(sorted.join('\n'))] = {
      hosts: sorted,
      label: read.label,
      source: read.source,
      since,
      until: read.until,
      sessions: read.sessions,
      days,
    };
  }
  return { version: 2, machines };
}

/** A day plus or minus a number of days. */
function shiftDay(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The usage of the document as of the day `today`: per machine, the last 90
 * days it covers; per agent, the window across the machines, all time from
 * the first day kept, the active days and the months. Machines are added
 * only for the same agent, and each host counts once.
 */
export function usageStatsOf(cache: UsageCache, asOf: string, today: string): UsageStats {
  const since = shiftDay(today, -(AgentStats.usageWindowDays - 1));
  const inWindow = (day: string) => day >= since && day <= today;
  const machines: UsageMachine[] = Object.entries(cache.machines)
    .filter(([, host]) => host.until >= since)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([host, kept]) => ({
      host,
      label: kept.label,
      source: kept.source,
      since: kept.since > since ? kept.since : since,
      until: kept.until < today ? kept.until : today,
      agents: AgentStats.agentKeys.flatMap((agent) => {
        const tokens = summed(
          Object.entries(kept.days)
            .filter(([day]) => inWindow(day))
            .map(([, ofDay]) => ofDay[agent] ?? zeroTokens),
        );
        return tokens.total > 0 ? [{ agent, tokens, sessions: kept.sessions[agent] ?? 0 }] : [];
      }),
    }));
  const agents = AgentStats.agentKeys.flatMap((agent): UsageAgent[] => {
    const byDay = new Map<string, Tokens>();
    for (const host of Object.values(cache.machines)) {
      for (const [day, ofDay] of Object.entries(host.days)) {
        const tokens = ofDay[agent];
        if (tokens && tokens.total > 0 && day <= today) {
          byDay.set(day, added(byDay.get(day) ?? zeroTokens, tokens));
        }
      }
    }
    if (byDay.size === 0) {
      return [];
    }
    const days = [...byDay.keys()].toSorted();
    const sum = (filter: (day: string) => boolean) =>
      summed([...byDay].filter(([day]) => filter(day)).map(([, tokens]) => tokens));
    const months = new Map<string, { tokens: number; activeDays: number }>();
    for (const [day, tokens] of byDay) {
      const month = months.get(day.slice(0, 7)) ?? { tokens: 0, activeDays: 0 };
      months.set(day.slice(0, 7), {
        tokens: month.tokens + tokens.total,
        activeDays: month.activeDays + 1,
      });
    }
    return [
      {
        agent,
        last90Days: sum(inWindow),
        allTime: sum(() => true),
        since: days[0] ?? today,
        activeDays: days.length,
        months: [...months]
          .toSorted(([a], [b]) => a.localeCompare(b))
          .map(([month, value]) => ({ month, ...value })),
      },
    ];
  });
  return { asOf, since, until: today, machines, agents };
}
