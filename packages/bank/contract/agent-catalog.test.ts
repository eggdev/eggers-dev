import { expect, test } from 'bun:test';

import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as AgentStatsFacts from '@repo/bank/contract/agent-stats-facts';
import * as Technologies from '@repo/bank/contract/technologies';
import * as AgentStatsTest from '@repo/bank/testing/agent-stats';

/*
 * The AI coding tools of the catalog match where a text names the tool, and
 * not where the same word means something else. The facts of Google
 * Antigravity say what was used.
 */

const namesIn = (text: string) => Technologies.findTechnologies([text]).map((match) => match.name);

test('each AI coding tool matches where the text names it', () => {
  const cases: [string, ReadonlyArray<string>][] = [
    [
      'Experience with AI coding agents such as Claude Code or Cursor',
      ['AI coding agents', 'Claude Code', 'Cursor'],
    ],
    ['Daily use of Cursor IDE and GitHub Copilot', ['Cursor', 'GitHub Copilot']],
    ['Cursor, Windsurf or Copilot', ['Cursor']],
    ['Shipped with OpenAI Codex', ['Codex']],
    ['Ran Codex agents beside Claude Code', ['Codex', 'Claude Code']],
    ['Built with Google Antigravity', ['Google Antigravity']],
    ['Claude Code, Codex and Antigravity', ['Claude Code', 'Codex', 'Google Antigravity']],
    ['agentic coding workflows', ['AI coding agents']],
  ];
  for (const [text, names] of cases) {
    expect(namesIn(text), text).toEqual(expect.arrayContaining([...names]));
  }
});

test('the same words with another meaning match no AI coding tool', () => {
  const tools = new Set(['Cursor', 'GitHub Copilot', 'Codex', 'Google Antigravity', 'Gemini CLI']);
  const cases = [
    'Microsoft 365 Copilot, Security Copilot, Copilot Studio and Einstein Copilot',
    'Cursor-based pagination over a PL/SQL cursor',
    'Moved the cursor to the next row',
    'Food labels that follow the Codex Alimentarius',
    'Antigravity research at the physics lab',
  ];
  for (const text of cases) {
    expect(
      namesIn(text).filter((name) => tools.has(name)),
      text,
    ).toEqual([]);
  }
});

test('the facts of T3 Code provider antigravity name Gemini in Google Antigravity, not Gemini CLI', () => {
  const document = AgentStatsTest.statsDocument();
  const t3 = document.t3
    ? {
        ...document.t3,
        agents: [
          ...document.t3.agents,
          {
            agent: 'antigravity' as const,
            runs: 416,
            threads: 46,
            agentHours: 42.6,
            pullRequests: 48,
            merged: 45,
            projects: 7,
            firstUse: '2026-12-02',
            lastUse: '2026-12-08',
            models: ['gemini-4-neon'],
          },
        ],
        total: { ...document.t3.total, runs: document.t3.total.runs + 416 },
      }
    : null;
  const texts = AgentStatsFacts.statsFactsOf({ ...document, t3 }).map((fact) => fact.text);
  expect(texts).toContain(
    'Ran 416 Gemini agent runs in Google Antigravity across 46 threads in T3 Code since December 2026',
  );
  expect(texts).toContain(
    'Ran 2,716 agent runs with Claude Code, Codex and Google Antigravity in T3 Code since October 2026, up to 9 at once',
  );
  expect(texts.join('\n')).not.toContain('Gemini CLI');
});

test('a merge compares times, not their text', () => {
  const kept = AgentStatsTest.statsDocument('2026-12-08T20:00:00.5Z');
  const next = {
    ...AgentStatsTest.statsDocument('2026-12-08T20:00:00.000Z', 2),
    asOf: '2026-12-08T20:00:00.000Z',
  };
  // "…00.000Z" sorts before "…00.5Z" as text and as a time, but "…00Z" sorts after both as text.
  const later = {
    ...AgentStatsTest.statsDocument('2026-12-08T20:00:01Z', 3),
    asOf: '2026-12-08T20:00:01Z',
  };
  expect(AgentStats.mergedAgentStats(kept, next).t3).toEqual(kept.t3);
  expect(AgentStats.mergedAgentStats(kept, later).t3).toEqual(later.t3);
  const earlier = {
    ...AgentStatsTest.statsDocument('2026-12-08T19:59:59Z', 4),
    asOf: '2026-12-08T19:59:59Z',
  };
  expect(AgentStats.mergedAgentStats(kept, earlier).t3).toEqual(kept.t3);
});
