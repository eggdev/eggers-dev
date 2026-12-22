import { expect, test } from 'bun:test';

import * as AgentStatsFacts from '@repo/bank/contract/agent-stats-facts';
import * as AgentStats from '@repo/bank/service/agent-stats';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import * as AgentStats2 from '@repo/bank/testing/agent-stats';
import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Fits from '@repo/jobs/repo/fits';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/*
 * The agent stats facts in a fit rating and a resume, with a scripted model:
 * a posting that asks for AI coding agents finds them, and the writer cites
 * them on the resume whole, as daily measures.
 */

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 8, 21, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
}

const jobs = [RateJob.rateJobs, RateJob.rateNewJobs, RateJob.checkModel, WriteResume.writeResumes];
const runJobs = JobRunnerServer.runDueJobs<JobServicesOf<typeof jobs>>(jobs);

/** The bank as the first upload of the agent stats leaves it, through the event log as the route commits. */
const seedStats = (document = AgentStats2.statsDocument()) =>
  Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `system:test-stats:${stamp++}`, (tx) =>
      AgentStats.syncAgentStats(tx, org, document, new Date(document.asOf)),
    );
  });

/** The `F` label of a stats fact in the prompt: facts list by the time they were added, then by ID. */
const labelOf = (key: string) => {
  const ids = AgentStatsFacts.statsFactsOf(AgentStats2.statsDocument())
    .map((fact) => AgentStats.statsFactIdOf(fact.key))
    .toSorted();
  return `F${String(ids.indexOf(AgentStats.statsFactIdOf(key)) + 1)}`;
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
  const model = Model.fakeModel();
  model.answer(rating);
  const fits = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedStats();
      yield* addJob;
      yield* runJobs;
      return yield* Fits.readFits(yield* Database2.Database, org);
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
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
      factIds: [AgentStats.statsFactIdOf(runs), AgentStats.statsFactIdOf(commits)],
    },
    {
      kind: 'required',
      text: 'Experience with agentic coding workflows',
      status: 'found',
      factIds: [AgentStats.statsFactIdOf('t3-runs-total')],
    },
  ]);
});

test('a daily measure goes on the resume as its fact, whole, with no writer call, and a quoted line follows the next refresh', async () => {
  const model = Model.fakeModel();
  model.answer(rating, { json: { summary: [] } });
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
      const written = yield* Resumes.findResume(yield* Database2.Database, org, 'j1');
      yield* seedStats(AgentStats2.statsDocument('2026-12-09T20:00:00.000Z', 1.1));
      return [written, yield* bankRecordsOf(yield* Database2.Database, org)] as const;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  // The rating, then the summary: no writer call words a daily measure.
  expect(model.requests).toHaveLength(2);
  expect(model.requests[1]?.instructions).toContain('summary at the top');
  const lines = stored?.lines ?? [];
  // The adjacent point's fact and the backed point's, each quoted whole, the higher first.
  expect(lines.map((line) => line.factIds)).toEqual([
    [AgentStats.statsFactIdOf(runs)],
    [AgentStats.statsFactIdOf('t3-runs-total')],
  ]);
  expect(lines[0]?.text).toBe(
    'Ran 2,000 Claude Code agent runs across 200 threads in T3 Code since October 2026',
  );
  // After the next day's refresh, each quoted line shows the new numbers, so no line states an old one.
  const grounding = ResumeGrounding.groundingOf({
    ...refreshed,
    profile: { headline: '', pitch: '' },
  });
  expect(lines.every((line) => ResumeGrounding.groundedLine(line, grounding))).toBe(true);
  expect(lines[0] && ResumeGrounding.currentLine(lines[0], grounding).text).toBe(
    'Ran 2,200 Claude Code agent runs across 220 threads in T3 Code since October 2026',
  );
});
