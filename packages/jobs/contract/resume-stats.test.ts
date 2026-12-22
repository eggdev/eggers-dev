import { expect, test } from 'bun:test';

import * as AgentStatsFacts from '@repo/bank/contract/agent-stats-facts';
import type { Fact, Project } from '@repo/bank/contract/bank';
import * as AgentStats from '@repo/bank/testing/agent-stats';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';

/*
 * The freshness rule of the agent stats: a resume line that quotes a stats
 * fact whole follows the fact through each daily refresh, and no line ever
 * states a number that no current fact holds.
 */

const at = '2026-12-08T20:00:00.000Z';

const project: Project = {
  id: 'agent-stats',
  roleId: '',
  name: 'Agent-driven development',
  context: '',
  action: '',
  result: '',
  learning: '',
  private: false,
  createdAt: at,
  updatedAt: at,
};

/** The bank on the day of `document`: its stats facts, and one fact of the owner's. */
function bankOf(document = AgentStats.statsDocument()) {
  const facts: Fact[] = AgentStatsFacts.statsFactsOf(document).map(({ key, text }) => ({
    id: `agent-stats-${key}`,
    projectId: project.id,
    text,
    source: 'agent-stats',
    private: false,
    createdAt: at,
    updatedAt: at,
  }));
  facts.push({
    id: 'own',
    projectId: project.id,
    text: 'Ran 5 Claude Code sessions a day',
    source: 'owner',
    private: false,
    createdAt: at,
    updatedAt: at,
  });
  return ResumeGrounding.groundingOf({
    roles: [],
    projects: [project],
    facts,
    technologies: [],
    profile: { headline: '', pitch: '' },
  });
}

const runs = 'agent-stats-t3-runs-claude-code';
const today = bankOf();
const tomorrow = bankOf(AgentStats.statsDocument('2026-12-09T20:00:00.000Z', 1.1));

/** A line as the writer stored it today, with the basis of today's sources. */
function stored(text: string, factIds: ReadonlyArray<string>): ResumeLine {
  return {
    part: 'Result',
    text,
    factIds,
    basis: ResumeGrounding.basisOf(today.sourcesOf({ part: 'Result', factIds }) ?? []),
  };
}

test('a line that quotes a stats fact whole follows its current text through a refresh', () => {
  const line = stored(
    'Ran 2,000 Claude Code agent runs across 200 threads in T3 Code since October 2026.',
    [runs],
  );
  expect(ResumeGrounding.groundedLine(line, today)).toBe(true);
  expect(ResumeGrounding.groundedLine(line, tomorrow)).toBe(true);
  expect(ResumeGrounding.currentLine(line, tomorrow).text).toBe(
    'Ran 2,200 Claude Code agent runs across 220 threads in T3 Code since October 2026',
  );
  // On the day it was written, it shows its fact as it stands.
  expect(ResumeGrounding.currentLine(line, today).text).toBe(
    'Ran 2,000 Claude Code agent runs across 200 threads in T3 Code since October 2026',
  );
});

test('a line follows the rolling windows too, whose day changes each refresh', () => {
  const recent = stored('Ran 900 agent runs in T3 Code in the 30 days to December 8, 2026', [
    'agent-stats-t3-runs-30-days',
  ]);
  expect(ResumeGrounding.currentLine(recent, tomorrow).text).toBe(
    'Ran 990 agent runs in T3 Code in the 30 days to December 9, 2026',
  );
  const tokens = stored(
    'Used 20.0B tokens with Claude Code in the last 90 days, as T3 Code measures it',
    ['agent-stats-usage-tokens-90-days-claude-code'],
  );
  expect(ResumeGrounding.currentLine(tokens, tomorrow).text).toBe(
    'Used 22.0B tokens with Claude Code in the last 90 days, as T3 Code measures it',
  );
});

test('a reworded line about a stats fact hides once the numbers change, so it never states an old one', () => {
  const reworded = stored('Directed 2,000 Claude Code agent runs in T3 Code', [runs]);
  expect(ResumeGrounding.groundedLine(reworded, today)).toBe(true);
  expect(ResumeGrounding.groundedLine(reworded, tomorrow)).toBe(false);
});

test("only a stats fact is followed: an owner's fact of the same shape is not", () => {
  const owner = stored('Ran 7 Claude Code sessions a day', ['own']);
  expect(ResumeGrounding.currentLine(owner, today)).toBe(owner);
  expect(ResumeGrounding.groundedLine(owner, today)).toBe(false);
  // A line that names another measure does not take this fact's text.
  const other = stored('Ran 2,000 agent runs with Claude Code and Codex', [runs]);
  expect(ResumeGrounding.currentLine(other, tomorrow)).toBe(other);
});

test('a fact the owner deleted takes its lines with it', () => {
  const line = stored('Using Claude Code since August 2025', [
    'agent-stats-github-since-claude-code',
  ]);
  const gone = ResumeGrounding.groundingOf({
    roles: [],
    projects: [project],
    facts: [],
    technologies: [],
    profile: { headline: '', pitch: '' },
  });
  expect(ResumeGrounding.groundedLine(line, gone)).toBe(false);
});
