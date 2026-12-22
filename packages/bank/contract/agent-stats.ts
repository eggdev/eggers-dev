import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as ContractRecord from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';
import { route } from '@repo/sync/contract/route';

/**
 * The agent stats: how much the owner uses AI coding agents, measured on
 * their own machines by `tools/agent-stats.ts` and sent to the studio once
 * a day. This file is the document that the collector writes and the server
 * checks. It holds aggregate numbers only: no message, prompt, path, thread
 * title or repository name.
 *
 * Three sources stay apart, and no count is ever added across them:
 *
 * - `github`: commits by the owner that carry an agent's `Co-Authored-By`
 *   trailer, and pull requests whose body carries an agent's footer.
 * - `t3`: the runs of T3 Code, from its own database.
 * - `usage`: the tokens of T3 Code's Usage tab, per machine.
 *
 * Each source carries its own `asOf`. A document may leave a source out
 * (`null`), as when GitHub refused a query: the server then keeps the source
 * from the last document, since a source that was not read is not zero.
 */

/** The agents, by key. T3 Code's local experiments (pi, qwen) are left out. */
export const agentKeys = ['claude-code', 'codex', 'antigravity'] as const;
export type AgentKey = (typeof agentKeys)[number];

/**
 * The name of each agent's tool, as a fact writes it. T3 Code's provider
 * `antigravity` runs Gemini models in Google Antigravity, which is not
 * Gemini CLI, so the facts name Google Antigravity.
 */
export const agentNames: Readonly<globalThis.Record<AgentKey, string>> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  antigravity: 'Google Antigravity',
};

/** What an agent's runs and tokens are, as a fact says it: "Gemini agent runs in Google Antigravity". */
export const agentRunNames: Readonly<globalThis.Record<AgentKey, string>> = {
  'claude-code': 'Claude Code agent runs',
  codex: 'Codex agent runs',
  antigravity: 'Gemini agent runs in Google Antigravity',
};
export const agentUseNames: Readonly<globalThis.Record<AgentKey, string>> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  antigravity: 'Gemini in Google Antigravity',
};

/** One month of GitHub attribution of one agent. */
export type GithubMonth = {
  readonly month: string;
  readonly commits: number;
  readonly pullRequests: number;
};

/** The GitHub attribution of one agent. A day is `YYYY-MM-DD`, or '' when there is none. */
export type GithubAgent = {
  readonly agent: AgentKey;
  readonly commits: number;
  readonly pullRequests: number;
  readonly firstCommit: string;
  readonly firstPullRequest: string;
  readonly months: ReadonlyArray<GithubMonth>;
};

export type GithubStats = { readonly asOf: string; readonly agents: ReadonlyArray<GithubAgent> };

/**
 * The completed runs of one agent in T3 Code. `agentHours` is the sum of each
 * run's time from start to completion: parallel runs overlap, so it is more
 * than the hours on a clock. `models` are the models the runs selected.
 */
export type T3Agent = {
  readonly agent: AgentKey;
  readonly runs: number;
  readonly threads: number;
  readonly agentHours: number;
  readonly pullRequests: number;
  readonly merged: number;
  readonly projects: number;
  readonly firstUse: string;
  readonly lastUse: string;
  readonly models: ReadonlyArray<string>;
};

/** Runs, threads and agent hours over some span. */
export type T3Span = {
  readonly runs: number;
  readonly threads: number;
  readonly agentHours: number;
};

/**
 * The runs of T3 Code. `total` counts each thread, pull request and project
 * once, though more than one agent worked in it. `peakParallel` is the most
 * runs that were running at one moment. `last30Days` ends at `asOf`.
 */
export type T3Stats = {
  readonly asOf: string;
  readonly agents: ReadonlyArray<T3Agent>;
  readonly total: T3Span & {
    readonly pullRequests: number;
    readonly merged: number;
    readonly projects: number;
    readonly peakParallel: number;
    readonly firstUse: string;
  };
  readonly last30Days: T3Span;
};

/**
 * Tokens as T3 Code's Usage tab counts them: `total` is uncached input,
 * cached input, cache creation and output. Reasoning tokens are part of
 * output for the providers that report them, so the total leaves them out.
 * `costUsd` is T3 Code's estimate at API list prices: the studio shows it,
 * and no fact states it.
 */
export type Tokens = {
  readonly total: number;
  readonly uncachedInput: number;
  readonly cachedInput: number;
  readonly cacheCreation: number;
  readonly output: number;
  readonly reasoning: number;
  readonly costUsd: number;
};

/**
 * One machine's part of the last 90 days. `host` is a hash of T3 Code's host
 * ID, so two machines never count one host twice, and `label` the name the
 * owner gave it. `since` and `until` are the days its numbers cover: a span
 * shorter than the window makes the total a lower bound, never a guess.
 * `source` is `t3-summary`, T3 Code's own Usage summary, or `raw-logs`, a
 * count of the session logs when the summary is missing.
 */
export type UsageMachine = {
  readonly host: string;
  readonly label: string;
  readonly source: 't3-summary' | 'raw-logs';
  readonly since: string;
  readonly until: string;
  readonly agents: ReadonlyArray<{
    readonly agent: AgentKey;
    readonly tokens: Tokens;
    readonly sessions: number;
  }>;
};

/** One month of one agent's tokens, across the machines. */
export type UsageMonth = {
  readonly month: string;
  readonly tokens: number;
  readonly activeDays: number;
};

/**
 * One agent across the machines. `last90Days` is the window that ends at
 * the source's `until`. `allTime` adds every day the collector has kept,
 * from `since`. `activeDays` counts the days with any tokens.
 */
export type UsageAgent = {
  readonly agent: AgentKey;
  readonly last90Days: Tokens;
  readonly allTime: Tokens;
  readonly since: string;
  readonly activeDays: number;
  readonly months: ReadonlyArray<UsageMonth>;
};

export type UsageStats = {
  readonly asOf: string;
  readonly since: string;
  readonly until: string;
  readonly machines: ReadonlyArray<UsageMachine>;
  readonly agents: ReadonlyArray<UsageAgent>;
};

/** The document of one run of the collector, version 1. */
export type AgentStatsDocument = {
  readonly version: 1;
  readonly asOf: string;
  readonly github: GithubStats | null;
  readonly t3: T3Stats | null;
  readonly usage: UsageStats | null;
};

/** The limits of the check: anything past them is not a real measure. */
export const agentStatsLimits = {
  count: 10_000_000,
  hours: 1_000_000,
  tokens: 1e15,
  costUsd: 100_000_000,
  months: 240,
  models: 50,
  machines: 10,
  label: 40,
  /** The earliest day a measure may name. */
  earliest: '2020-01-01',
  /** How far a document's `asOf` may stand behind the server's clock. */
  oldestMs: 30 * 86_400_000,
  /** How far ahead of the server's clock a document's `asOf` may stand. */
  aheadMs: 10 * 60_000,
} as const;

/** The days of each window. */
export const usageWindowDays = 90;
export const t3RecentDays = 30;

/** The fresh source, unless it is missing or older than the kept one, compared as times, not as text. */
const newer = <S extends { readonly asOf: string }>(old: S | null, fresh: S | null) =>
  fresh !== null && (old === null || Date.parse(fresh.asOf) >= Date.parse(old.asOf)) ? fresh : old;

/**
 * The document that the server keeps: each source of the new document, or the
 * kept one where the new document left it out. A source older than the kept
 * one stays out too, so a late repeat never turns the numbers back.
 */
export function mergedAgentStats(
  kept: AgentStatsDocument | null,
  next: AgentStatsDocument,
): AgentStatsDocument {
  return {
    version: 1,
    asOf: kept && Date.parse(kept.asOf) > Date.parse(next.asOf) ? kept.asOf : next.asOf,
    github: newer(kept?.github ?? null, next.github),
    t3: newer(kept?.t3 ?? null, next.t3),
    usage: newer(kept?.usage ?? null, next.usage),
  };
}

/**
 * The project that holds the facts of the agent stats: one project of no
 * employer, since the facts describe a way of working across the owner's own
 * repositories, not a time at an employer or a product. The server creates
 * it once with this ID. The owner may rename it, move it under a role or
 * mark it "Private"; a refresh never writes it again.
 */
export const agentStatsProjectId = 'agent-stats';

/** Whether an ID is one the agent stats give their facts: `agent-stats-<key>`. */
export const isStatsFactId = (id: string) => id.startsWith(`${agentStatsProjectId}-`);

/** The ID of the one stats record of an organization. */
export const agentStatsId = 'agent-stats';

/** The technologies that the server confirms on the project once, by catalog key. */
export const agentStatsTechnologies = ['ai-coding-agents', 't3-code'] as const;

/** The catalog key of each agent, which the project confirms once the agent has a measure. */
export const agentTechnologies: Readonly<globalThis.Record<AgentKey, string>> = {
  'claude-code': 'claude-code',
  codex: 'codex',
  antigravity: 'antigravity',
};

/**
 * The stats as the server keeps them: the merged document of the last
 * uploads, and its `asOf`. Only the server writes it. The studio reads it
 * to show "Stats as of" on the project, the tokens of each machine, and the
 * cost estimate, which no fact states.
 */
export const agentStatsRecord = ContractRecord.record('AgentStats', {
  fields: {
    id: 'string',
    asOf: 'string',
    document: 'json',
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type AgentStats = RowOf<typeof agentStatsRecord>;

/**
 * The upload of the collector. Only the Cloudflare Access service token
 * that the API names in `ACCESS_AGENT_STATS_CLIENT_ID` may call it; every
 * other route refuses that token. The body is one `AgentStatsDocument`,
 * which `readAgentStats` checks whole.
 */
export const uploadAgentStats = route('bank/upload-agent-stats', {
  method: 'POST',
  path: '/studio/agent-stats',
  body: { version: 'integer', asOf: 'string', github: 'json', t3: 'json', usage: 'json' },
  says: "The agent stats collector on the owner's machine sends the measures of the day.",
});

/** How many days old the stats may be before the studio flags them. */
export const staleStatsDays = 3;

/** The whole days from `asOf` to `now`. */
export const statsAgeDays = (asOf: string, now: number) =>
  Math.max(0, Math.floor((now - Date.parse(asOf)) / 86_400_000));

/**
 * Who wrote a fact: the owner, or the agent stats (`agent-stats`), which keep
 * their facts up to date, so the server refuses an edit of their text. A
 * fact saved before the field was the owner's: read a missing one with
 * `factSourceOf`. The migration `20261208211952_agent_stats` gives each fact from before
 * the source `owner`.
 */
export const factSources = ['owner', 'agent-stats'] as const;
export type FactSource = (typeof factSources)[number];

/** Who wrote a fact; a fact from before the field is the owner's. */
export const factSourceOf = (fact: { readonly source?: FactSource | null }): FactSource =>
  fact.source ?? 'owner';

/** Whether the agent stats keep the fact. */
export const isStatsFact = (fact: { readonly source?: FactSource | null }) =>
  factSourceOf(fact) === 'agent-stats';
