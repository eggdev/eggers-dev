import * as AgentStats from '@repo/bank/contract/agent-stats';
import type { AgentKey, AgentStatsDocument } from '@repo/bank/contract/agent-stats';

/**
 * The facts that the agent stats keep in the bank: short, public by
 * default, and each one names its own measure, its source and its start, so
 * every number of a resume line that quotes one stands in the fact. No fact
 * adds a count of one source to a count of another. A count under
 * `leastCount` writes no fact: a handful of runs is not a claim worth a line.
 */

/** One fact of the stats: its stable key and its sentence. */
export type StatsFact = { readonly key: string; readonly text: string };

/** The smallest count that makes a fact. */
export const leastCount = 10;

/** The smallest token total that makes a fact of one agent's tokens. */
export const leastTokens = 1e9;

const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** A whole number with its thousands, such as 3,138. */
export const countText = (value: number) => Math.floor(value).toLocaleString('en-US');

/** `YYYY-MM-DD` or `YYYY-MM` as "August 2025". */
export function monthYear(value: string): string {
  const [year, month] = value.split('-');
  return `${monthNames[Number(month) - 1] ?? ''} ${year ?? ''}`;
}

/** `YYYY-MM-DD` as "December 8, 2026". */
export function dayText(value: string): string {
  const name = monthNames[Number(value.slice(5, 7)) - 1] ?? '';
  return `${name} ${String(Number(value.slice(8, 10)))}, ${value.slice(0, 4)}`;
}

/**
 * Tokens rounded down, so a fact never states more than was used: 52.7B,
 * 830M, or a whole number under a million.
 */
export function tokenText(value: number): string {
  if (value >= 1e9) {
    return `${(Math.floor(value / 1e8) / 10).toFixed(1)}B`;
  }
  if (value >= 1e6) {
    return `${String(Math.floor(value / 1e6))}M`;
  }
  return countText(value);
}

/** Names as a sentence lists them: "Claude Code, Codex and Google Antigravity". */
export function listText(names: ReadonlyArray<string>): string {
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}

const inOrder = <T extends { readonly agent: AgentKey }>(items: ReadonlyArray<T>) =>
  items.toSorted(
    (a, b) => AgentStats.agentKeys.indexOf(a.agent) - AgentStats.agentKeys.indexOf(b.agent),
  );

function githubFacts(github: AgentStatsDocument['github']): StatsFact[] {
  return inOrder(github?.agents ?? []).flatMap((item) => {
    const name = AgentStats.agentNames[item.agent];
    const facts: StatsFact[] = [];
    if (item.commits >= leastCount) {
      facts.push(
        {
          key: `github-since-${item.agent}`,
          text: `Using ${name} since ${monthYear(item.firstCommit)}`,
        },
        {
          key: `github-commits-${item.agent}`,
          text: `Co-authored ${countText(item.commits)} commits with ${name} on GitHub since ${monthYear(item.firstCommit)}`,
        },
      );
    }
    if (item.pullRequests >= leastCount && item.firstPullRequest !== '') {
      facts.push({
        key: `github-pull-requests-${item.agent}`,
        text: `Opened ${countText(item.pullRequests)} pull requests written with ${name} on GitHub since ${monthYear(item.firstPullRequest)}`,
      });
    }
    return facts;
  });
}

function t3Facts(t3: AgentStatsDocument['t3']): StatsFact[] {
  if (!t3) {
    return [];
  }
  const agents = inOrder(t3.agents).filter((item) => item.runs > 0);
  const facts: StatsFact[] = agents
    .filter((item) => item.runs >= leastCount)
    .map((item) => ({
      key: `t3-runs-${item.agent}`,
      text: `Ran ${countText(item.runs)} ${AgentStats.agentRunNames[item.agent]} across ${countText(item.threads)} threads in T3 Code since ${monthYear(item.firstUse)}`,
    }));
  const { total } = t3;
  const since = monthYear(total.firstUse);
  if (agents.length >= 2 && total.runs >= leastCount) {
    const names = listText(agents.map((item) => AgentStats.agentNames[item.agent]));
    const parallel =
      total.peakParallel >= 2 ? `, up to ${countText(total.peakParallel)} at once` : '';
    facts.push({
      key: 't3-runs-total',
      text: `Ran ${countText(total.runs)} agent runs with ${names} in T3 Code since ${since}${parallel}`,
    });
  }
  if (total.agentHours >= leastCount) {
    facts.push({
      key: 't3-agent-hours',
      text: `Logged ${countText(total.agentHours)} hours of agent run time in T3 Code since ${since}, summed over runs that overlap`,
    });
  }
  if (total.pullRequests >= leastCount) {
    facts.push({
      key: 't3-pull-requests',
      text: `Linked ${countText(total.pullRequests)} pull requests to T3 Code agent threads since ${since}, ${countText(total.merged)} of them merged`,
    });
  }
  if (t3.last30Days.runs >= leastCount) {
    facts.push({
      key: 't3-runs-30-days',
      text: `Ran ${countText(t3.last30Days.runs)} agent runs in T3 Code in the 30 days to ${dayText(t3.asOf.slice(0, 10))}`,
    });
  }
  return facts;
}

function usageFacts(usage: AgentStatsDocument['usage']): StatsFact[] {
  if (!usage) {
    return [];
  }
  const historical = inOrder(usage.agents).filter((item) => item.allTime.total > 0);
  const agents = historical.filter((item) => item.last90Days.total > 0);
  const facts: StatsFact[] = [];
  const recent = agents.reduce((sum, item) => sum + item.last90Days.total, 0);
  const names = listText(agents.map((item) => AgentStats.agentNames[item.agent]));
  if (recent >= leastTokens) {
    facts.push({
      key: 'usage-tokens-90-days',
      text: `Used ${tokenText(recent)} tokens with ${names} in the last ${String(AgentStats.usageWindowDays)} days, as T3 Code measures it`,
    });
  }
  if (agents.length >= 2) {
    for (const item of agents.filter((entry) => entry.last90Days.total >= leastTokens)) {
      facts.push({
        key: `usage-tokens-90-days-${item.agent}`,
        text: `Used ${tokenText(item.last90Days.total)} tokens with ${AgentStats.agentUseNames[item.agent]} in the last ${String(AgentStats.usageWindowDays)} days, as T3 Code measures it`,
      });
    }
  }
  // All time says more than the window only once the kept days reach past it.
  const since = historical.map((item) => item.since).toSorted()[0] ?? '';
  const windowStart = new Date(
    Date.parse(`${usage.until}T00:00:00Z`) - (AgentStats.usageWindowDays - 1) * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  const allTime = historical.reduce((sum, item) => sum + item.allTime.total, 0);
  if (since !== '' && since < windowStart && allTime >= leastTokens) {
    const historicalNames = listText(historical.map((item) => AgentStats.agentNames[item.agent]));
    facts.push({
      key: 'usage-tokens-all-time',
      text: `Used ${tokenText(allTime)} tokens with ${historicalNames} since ${monthYear(since)}, as T3 Code measures it`,
    });
  }
  return facts;
}

/** The facts of a document, in the order the project lists them: GitHub, T3 Code runs, then tokens. */
export function statsFactsOf(document: AgentStatsDocument): ReadonlyArray<StatsFact> {
  return [...githubFacts(document.github), ...t3Facts(document.t3), ...usageFacts(document.usage)];
}

const numberOrDate = new RegExp(
  `[+\\-−]?\\p{N}+(?:[.,]\\p{N}+)*[BMK]?|\\b(?:${monthNames.join('|')})\\b`,
  'gu',
);

/**
 * The shape of a stats fact: its text with each number, token amount and
 * month name masked. A refresh changes the numbers of a fact and keeps its
 * shape, so a resume line that quoted the fact can follow its current text.
 * See `followedFact` in `packages/jobs/contract/resume-grounding.ts`.
 */
export const statsShapeOf = (text: string) =>
  text
    .trim()
    .replace(/[.\s]+$/u, '')
    .replaceAll(numberOrDate, '#')
    .replaceAll(/\s+/gu, ' ')
    .toLowerCase();
