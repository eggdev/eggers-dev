import type { AgentStatsDocument, Tokens } from '@repo/bank/contract/agent-stats';

/*
 * An agent stats document for tests, with invented numbers. `scaled` grows
 * every count, as a later day's refresh does.
 */

/** Tokens whose total is the sum of its parts, as the check requires. */
export function tokensOf(cachedInput: number, output = 0, costUsd = 0): Tokens {
  return {
    total: cachedInput + output,
    uncachedInput: 0,
    cachedInput,
    cacheCreation: 0,
    output,
    reasoning: 0,
    costUsd,
  };
}

/** A whole document as of `asOf`, with each count times `scale`. */
export function statsDocument(asOf = '2026-12-08T20:00:00.000Z', scale = 1): AgentStatsDocument {
  const n = (value: number) => Math.round(value * scale);
  const day = asOf.slice(0, 10);
  return {
    version: 1,
    asOf,
    github: {
      asOf,
      agents: [
        {
          agent: 'claude-code',
          commits: n(1200),
          pullRequests: n(300),
          firstCommit: '2025-08-05',
          firstPullRequest: '2025-09-02',
          months: [
            { month: '2025-08', commits: n(200), pullRequests: 0 },
            { month: '2025-09', commits: n(1000), pullRequests: n(300) },
          ],
        },
        {
          agent: 'codex',
          commits: 4,
          pullRequests: 0,
          firstCommit: '2026-11-10',
          firstPullRequest: '',
          months: [{ month: '2026-11', commits: 4, pullRequests: 0 }],
        },
      ],
    },
    t3: {
      asOf,
      agents: [
        {
          agent: 'claude-code',
          runs: n(2000),
          threads: n(200),
          agentHours: n(250),
          pullRequests: n(80),
          merged: n(60),
          projects: 6,
          firstUse: '2026-10-28',
          lastUse: day,
          models: ['claude-opus-5-5', 'claude-fable-5-2'],
        },
        {
          agent: 'codex',
          runs: n(300),
          threads: n(100),
          agentHours: n(30),
          pullRequests: n(20),
          merged: n(10),
          projects: 3,
          firstUse: '2026-11-06',
          lastUse: day,
          models: ['gpt-6.2-sol'],
        },
      ],
      total: {
        runs: n(2000) + n(300),
        threads: n(280),
        agentHours: n(280),
        pullRequests: n(90),
        merged: n(65),
        projects: 7,
        peakParallel: 9,
        firstUse: '2026-10-28',
      },
      last30Days: { runs: n(900), threads: n(90), agentHours: n(120) },
    },
    usage: {
      asOf,
      since: '2026-09-10',
      until: day,
      machines: [
        {
          host: 'aaaaaaaaaaaa',
          label: 'Workstation',
          source: 't3-summary',
          since: '2026-10-05',
          until: day,
          agents: [
            { agent: 'claude-code', tokens: tokensOf(n(20e9), n(50e6), 4000), sessions: 400 },
            { agent: 'codex', tokens: tokensOf(n(3e9), n(10e6), 900), sessions: 200 },
          ],
        },
      ],
      agents: [
        {
          agent: 'claude-code',
          last90Days: tokensOf(n(20e9), n(50e6), 4000),
          allTime: tokensOf(n(20e9), n(50e6), 4000),
          since: '2026-10-05',
          activeDays: 60,
          months: [{ month: '2026-10', tokens: n(20e9) + n(50e6), activeDays: 25 }],
        },
        {
          agent: 'codex',
          last90Days: tokensOf(n(3e9), n(10e6), 900),
          allTime: tokensOf(n(3e9), n(10e6), 900),
          since: '2026-10-05',
          activeDays: 30,
          months: [{ month: '2026-10', tokens: n(3e9) + n(10e6), activeDays: 12 }],
        },
      ],
    },
  };
}
