import { expect, test } from 'bun:test';

import { statsFactsOf } from '@repo/bank/contract/agent-stats-facts';
import { statsFactIdOf, syncAgentStats } from '@repo/bank/service/agent-stats';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { statsDocument } from '@repo/bank/testing/agent-stats';
import { testActor } from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import { currentLine, groundedLine, groundingOf } from '@repo/jobs/contract/resume-grounding';
import { checkModel, rateJobs, rateNewJobs } from '@repo/jobs/jobs/rate-job';
import { writeResumes } from '@repo/jobs/jobs/write-resume';
import { readFits } from '@repo/jobs/repo/fits';
import { findResume } from '@repo/jobs/repo/resumes';
import { JobsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { fakeModel } from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/*
 * The agent stats facts in a fit rating and a resume, with a scripted model:
 * a posting that asks for AI coding agents finds them, and the writer cites
 * them under the resume check.
 */

const org = testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 8, 21, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: testActor }),
    );
  });
}

const jobs = [rateJobs, rateNewJobs, checkModel, writeResumes];
const runJobs = runDueJobs<JobServicesOf<typeof jobs>>(jobs);

/** The bank as the first upload of the agent stats leaves it, through the event log as the route commits. */
const seedStats = (document = statsDocument()) =>
  Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, `system:test-stats:${stamp++}`, (tx) =>
      syncAgentStats(tx, org, document, new Date(document.asOf)),
    );
  });

/** The `F` label of a stats fact in the prompt: facts list by the time they were added, then by ID. */
const labelOf = (key: string) => {
  const ids = statsFactsOf(statsDocument())
    .map((fact) => statsFactIdOf(fact.key))
    .toSorted();
  return `F${String(ids.indexOf(statsFactIdOf(key)) + 1)}`;
};

const posting = [
  'Brindlewood Maps builds its maps with a small team.',
  'Requirements:',
  '- Experience with AI coding agents such as Claude Code or Cursor',
  '- Experience with agentic coding workflows',
  '- Strong TypeScript',
].join('\n');

const addJob = act(addJobServer, {
  id: 'j1',
  url: '',
  read: false,
  company: 'Brindlewood Maps',
  title: 'Software Engineer',
  place: 'Oslo',
  posting,
  at: nextAt(),
});

const runs = 't3-runs-claude-code';
const commits = 'github-commits-claude-code';

const rating = {
  json: {
    score: 7,
    recommendation: 'Apply',
    summary: 'Your agent work fits the posting.',
    strengths: [{ text: 'Runs Claude Code agents every day', facts: [labelOf(runs)] }],
    gaps: ['The posting asks for TypeScript. The bank names none.'],
    qualifications: [
      {
        text: 'Experience with AI coding agents such as Claude Code or Cursor',
        kind: 'required',
        status: 'found',
        facts: [labelOf(runs), labelOf(commits)],
      },
      {
        text: 'Experience with agentic coding workflows',
        kind: 'required',
        status: 'found',
        facts: [labelOf('t3-runs-total')],
      },
      { text: 'Strong TypeScript', kind: 'required', status: 'missing', facts: [] },
    ],
  },
};

test('a posting that asks for AI coding agents finds them in the stats facts and the project technologies', async () => {
  const model = fakeModel();
  model.answer(rating);
  const fits = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedStats();
      yield* addJob;
      yield* runJobs;
      return yield* readFits(yield* Database, org);
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  const request = model.requests[0];
  // The prompt carries each stats fact under its label, and the matched technologies.
  expect(request?.context).toContain(
    `[${labelOf(runs)}] Ran 2,000 Claude Code agent runs across 200 threads in T3 Code since October 2026`,
  );
  expect(request?.question).toContain('AI coding agents');
  const [fit] = fits;
  expect(fit?.technologies?.map((item) => [item.name, item.count])).toEqual([
    ['AI coding agents', 1],
    ['Claude Code', 1],
    ['Cursor', 0],
    ['TypeScript', 0],
  ]);
  expect(fit?.qualifications?.slice(0, 2)).toEqual([
    // Adjacent: the facts show Claude Code, and the line also names Cursor,
    // which the owner never confirmed, so the studio holds it at unclear.
    {
      kind: 'required',
      text: 'Experience with AI coding agents such as Claude Code or Cursor',
      status: 'unclear',
      factIds: [statsFactIdOf(runs), statsFactIdOf(commits)],
    },
    {
      kind: 'required',
      text: 'Experience with agentic coding workflows',
      status: 'found',
      factIds: [statsFactIdOf('t3-runs-total')],
    },
  ]);
});

const resume = {
  json: {
    summary: [],
    lines: [
      {
        part: 'Result',
        text: 'Ran 2,000 Claude Code agent runs across 200 threads in T3 Code since October 2026',
        facts: [labelOf(runs)],
      },
      {
        part: 'Action',
        text: 'Directed 2,300 agent runs with Claude Code and Codex in T3 Code',
        facts: [labelOf('t3-runs-total')],
      },
      { part: 'Result', text: 'Ran 5,000 Claude Code agent runs', facts: [labelOf(runs)] },
    ],
  },
};

/** The model's check of the one reworded line that passes the rules. */
const checks = { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } };

test('the writer cites the stats facts under the resume check, and a quoted line follows the next refresh', async () => {
  const model = fakeModel();
  model.answer(rating, resume, checks);
  const [stored, refreshed] = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedStats();
      yield* act(editProfileServer, {
        headline: 'Software engineer',
        pitch: 'I build with AI coding agents.',
        at: nextAt(),
      });
      yield* addJob;
      yield* runJobs;
      yield* act(setStageServer, { id: 'j1', stage: 'Saved', at: nextAt() });
      yield* runJobs;
      const written = yield* findResume(yield* Database, org, 'j1');
      yield* seedStats(statsDocument('2026-12-09T20:00:00.000Z', 1.1));
      return [written, yield* bankRecordsOf(yield* Database, org)] as const;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  const lines = (stored?.lines ?? []).map(({ basis: _basis, ...line }) => line);
  // The writer is told which facts are daily measures, to quote them whole.
  expect(model.requests[1]?.question).toContain(
    `Daily measures, which change each day: ${['github-commits-claude-code', 'github-pull-requests-claude-code', 'github-since-claude-code'].map(labelOf).join(', ')}`,
  );
  expect(lines).toEqual([
    // The line that claimed 5,000 runs falls back to its fact as written,
    // which the quoted line already holds, so one line stands, with the refusal.
    {
      part: 'Result',
      text: 'Ran 2,000 Claude Code agent runs across 200 threads in T3 Code since October 2026',
      factIds: [statsFactIdOf(runs)],
      refused: {
        text: 'Ran 5,000 Claude Code agent runs',
        reason: '“5000” is not in the facts behind this line.',
      },
    },
    {
      part: 'Action',
      text: 'Directed 2,300 agent runs with Claude Code and Codex in T3 Code',
      factIds: [statsFactIdOf('t3-runs-total')],
    },
  ]);
  // After the next day's refresh, the quoted line shows the new numbers and
  // the reworded one hides, so no line states a number no fact holds.
  const grounding = groundingOf({ ...refreshed, profile: { headline: '', pitch: '' } });
  const [quoted, reworded] = stored?.lines ?? [];
  expect(quoted && groundedLine(quoted, grounding)).toBe(true);
  expect(quoted && currentLine(quoted, grounding).text).toBe(
    'Ran 2,200 Claude Code agent runs across 220 threads in T3 Code since October 2026',
  );
  expect(reworded && groundedLine(reworded, grounding)).toBe(false);
});
